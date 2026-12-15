"""
LLM客户端封装
统一使用OpenAI格式调用
"""

import json
import math
import os
import re
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from openai import OpenAI

from ..config import Config
from .openai_chat_compat import create_chat_completion, extract_chat_completion_text
from .logger import get_logger


logger = get_logger('policy.llm')


class LLMResponseError(ValueError):
    """A safe, structured error for unusable model responses."""

    def __init__(self, message: str, *, finish_reason: Optional[str] = None, category: Optional[str] = None):
        super().__init__(message)
        self.finish_reason = finish_reason
        self.category = category


def _is_response_format_unsupported(error: Exception) -> bool:
    """Detect an explicit provider rejection of JSON response_format."""

    if getattr(error, "status_code", None) not in {400, 422}:
        return False

    body = getattr(error, "body", None)
    if not isinstance(body, dict):
        return False

    details = body.get("error", body)
    if not isinstance(details, dict):
        return False

    param = str(details.get("param") or "").strip().lower()
    if param == "response_format" or param.startswith("response_format."):
        return True

    message = str(details.get("message") or "").lower()
    if "response_format" not in message:
        return False

    code = str(details.get("code") or "").lower()
    unsupported_codes = {
        "unsupported_parameter",
        "unsupported_value",
        "unknown_parameter",
        "invalid_parameter",
    }
    unsupported_phrases = (
        "not support",
        "unsupported",
        "unknown parameter",
        "unrecognized parameter",
    )
    return code in unsupported_codes or any(
        phrase in message for phrase in unsupported_phrases
    )


def _clean_chat_text(content: str) -> str:
    """Remove common reasoning wrappers and an outer Markdown JSON fence."""

    cleaned = re.sub(r'<think>[\s\S]*?</think>', '', content).strip()
    cleaned = cleaned.lstrip("\ufeff")
    cleaned = re.sub(r'^```(?:json)?\s*\n?', '', cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r'\n?```\s*$', '', cleaned)
    return cleaned.strip()


def _contains_additional_json_container(content: str) -> bool:
    """Return True when trailing text embeds another JSON object or array."""

    decoder = json.JSONDecoder()
    for match in re.finditer(r"[\[{]", content):
        try:
            value, _ = decoder.raw_decode(content[match.start():])
        except json.JSONDecodeError:
            continue
        if isinstance(value, (dict, list)):
            return True
    return False


class LLMClient:
    """LLM客户端"""
    
    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        model: Optional[str] = None
    ):
        self.api_key = api_key or Config.LLM_API_KEY
        self.base_url = base_url or Config.LLM_BASE_URL
        self.model = model or Config.LLM_MODEL_NAME
        
        if not self.api_key:
            raise ValueError("LLM_API_KEY 未配置")
        
        options = {}
        # An unset variable preserves the installed SDK's compatibility defaults.
        timeout = os.environ.get('LLM_REQUEST_TIMEOUT_SECONDS')
        if timeout is not None:
            try:
                value = float(timeout)
            except ValueError:
                raise ValueError('LLM_REQUEST_TIMEOUT_SECONDS must be a positive number') from None
            if not math.isfinite(value) or value <= 0:
                raise ValueError('LLM_REQUEST_TIMEOUT_SECONDS must be a positive number')
            options['timeout'] = value
        retries = os.environ.get('LLM_MAX_RETRIES')
        if retries is not None:
            if not re.fullmatch(r'\d+', retries):
                raise ValueError('LLM_MAX_RETRIES must be a nonnegative integer')
            options['max_retries'] = int(retries)
        self.client = OpenAI(
            api_key=self.api_key,
            base_url=self.base_url,
            **options,
        )

    def _create_completion(
        self,
        *,
        messages: List[Dict[str, str]],
        temperature: Optional[float],
        max_tokens: Optional[int],
        response_format: Optional[Dict[str, Any]],
        structured_output: bool = False,
    ) -> Any:
        """Observe one SDK call, including any SDK-managed transport retries.

        No prompt, completion body, credential, endpoint or provider error body
        is logged. SDK-internal retry attempts remain inside this call interval.
        """
        request_id = 'llm_' + uuid.uuid4().hex[:16]
        started = datetime.now(timezone.utc).isoformat()
        clock = time.monotonic()
        thread = threading.current_thread().name
        logger.info('LLM request started request_id=%s model=%s thread=%s started_at=%s',
                    request_id, self.model, thread, started)
        try:
            response = create_chat_completion(
                self.client, model=self.model, messages=messages,
                temperature=temperature, max_tokens=max_tokens,
                response_format=response_format,
                structured_output=structured_output,
            )
        except Exception as error:
            logger.warning('LLM request failed request_id=%s model=%s thread=%s ended_at=%s elapsed_seconds=%.3f error_type=%s',
                           request_id, self.model, thread, datetime.now(timezone.utc).isoformat(),
                           time.monotonic()-clock, type(error).__name__)
            raise
        choices = getattr(response, 'choices', None) or []
        reason = getattr(choices[0], 'finish_reason', None) if choices else None
        if reason not in {None, 'stop', 'length', 'tool_calls', 'content_filter', 'function_call'}:
            reason = 'other'
        logger.info('LLM request ended request_id=%s model=%s thread=%s ended_at=%s elapsed_seconds=%.3f finish_reason=%s',
                    request_id, self.model, thread, datetime.now(timezone.utc).isoformat(),
                    time.monotonic()-clock, reason or 'unknown')
        return response
    
    def chat(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.7,
        max_tokens: Optional[int] = 4096,
        response_format: Optional[Dict] = None,
        require_complete: bool = False,
    ) -> str:
        """
        发送聊天请求
        
        Args:
            messages: 消息列表
            temperature: 温度参数
            max_tokens: 最大token数
            response_format: 响应格式（如JSON模式）
            require_complete: 为True时拒绝提供方明确截断的文本，不将其当完整输出
            
        Returns:
            模型响应文本
        """
        response = self._create_completion(
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
            response_format=response_format,
        )
        choices = getattr(response, 'choices', None) or []
        if require_complete and choices and getattr(choices[0], 'finish_reason', None) == 'length':
            raise LLMResponseError('LLM returned truncated text', finish_reason='length', category='truncated_text')
        content = extract_chat_completion_text(response)
        return _clean_chat_text(content)
    
    def chat_json(
        self,
        messages: List[Dict[str, str]],
        temperature: float = 0.3,
        max_tokens: Optional[int] = 4096,
        max_attempts: int = 1,
        required_array_keys: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """
        发送聊天请求并返回JSON
        
        Args:
            messages: 消息列表
            temperature: 温度参数
            max_tokens: 最大token数
            max_attempts: 内容生成尝试次数（不含一次明确的JSON模式能力降级）
            required_array_keys: 可选，必须存在且为JSON数组的字段；不为缺失字段造空数组
            
        Returns:
            解析后的JSON对象
        """
        if max_attempts < 1:
            raise ValueError("max_attempts must be at least 1")
        if required_array_keys is not None and (
            not isinstance(required_array_keys, (list, tuple)) or any(
                not isinstance(key, str) or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]{0,63}', key)
                for key in required_array_keys
            )
        ):
            raise ValueError('required_array_keys must be a list of nonempty field names')
        array_keys = list(dict.fromkeys(required_array_keys or []))
        array_instruction = (' 必须包含以下字段，且每项必须是 JSON 数组（允许空数组）：'
                             + ', '.join(array_keys) + '。结构示例：'
                             + json.dumps({key: [] for key in array_keys}) + '。') if array_keys else ''

        response_format: Optional[Dict[str, str]] = {"type": "json_object"}
        request_max_tokens = max_tokens
        last_error: Optional[LLMResponseError] = None
        request_messages = [dict(message) for message in messages]
        format_instruction = '输出格式约束：仅返回一个顶层 JSON 对象，使用任务要求的字段；不要返回顶层数组、字符串、Markdown 或本体定义。字段名和字符串使用双引号。没有结果的数组字段返回空数组。'
        format_instruction += array_instruction
        if request_messages and request_messages[0].get('role') == 'system' and isinstance(request_messages[0].get('content'), str):
            request_messages[0]['content'] += '\n' + format_instruction
        else:
            request_messages.insert(0, {'role': 'system', 'content': format_instruction})

        for attempt in range(1, max_attempts + 1):
            # JSON-mode capability negotiation is separate from content
            # regeneration. An explicit response_format rejection may add one
            # request, but it must not consume a content attempt.
            while True:
                try:
                    response = self._create_completion(
                        messages=[dict(message) for message in request_messages],
                        temperature=temperature,
                        max_tokens=request_max_tokens,
                        response_format=response_format,
                        structured_output=True,
                    )
                except Exception as error:
                    if (
                        response_format is not None
                        and _is_response_format_unsupported(error)
                    ):
                        logger.warning(
                            "LLM provider explicitly rejected response_format; "
                            "retrying once with prompt-only JSON guidance"
                        )
                        response_format = None
                        continue
                    raise
                break

            try:
                value = self._parse_json_response(response)
                if any(not isinstance(value.get(key), list) for key in array_keys):
                    choices = getattr(response, 'choices', None) or []
                    reason = getattr(choices[0], 'finish_reason', None) if choices else None
                    raise LLMResponseError(
                        'LLM returned invalid JSON schema: required fields must be arrays',
                        finish_reason=reason, category='invalid_json_schema',
                    )
                return value
            except LLMResponseError as error:
                last_error = error
                if attempt >= max_attempts:
                    raise

                # A caller-supplied cap is the common cause of a partial JSON
                # object. Omit it for the one bounded retry so the provider can
                # use its model-specific output limit.
                had_token_cap = request_max_tokens is not None
                request_max_tokens = None
                request_messages.append({'role': 'user', 'content': '上次响应未通过 JSON 对象校验。请重新依据同一材料和字段要求输出完整的单个 JSON 对象，不增加事实，不把结果放在顶层数组或字符串中。' + array_instruction})
                logger.warning(
                    "LLM returned unusable JSON (finish_reason=%s); "
                    "retrying content generation%s",
                    error.finish_reason or "unknown",
                    " without an output token cap" if had_token_cap else "",
                )

        if last_error is not None:  # pragma: no cover - defensive loop guard
            raise last_error
        raise LLMResponseError("LLM did not produce a JSON response")

    @staticmethod
    def _parse_json_response(response: Any) -> Dict[str, Any]:
        choices = getattr(response, "choices", None) or []
        if not choices:
            raise LLMResponseError("LLM returned no choices")

        choice = choices[0]
        finish_reason = getattr(choice, "finish_reason", None)
        if finish_reason == "length":
            raise LLMResponseError(
                "LLM JSON output was truncated at the token limit",
                finish_reason=finish_reason,
            )
        if finish_reason not in {None, "stop"}:
            raise LLMResponseError(
                f"LLM JSON generation stopped unexpectedly ({finish_reason})",
                finish_reason=finish_reason,
            )

        content = _clean_chat_text(extract_chat_completion_text(response))
        if not content:
            raise LLMResponseError(
                "LLM returned empty JSON content",
                finish_reason=finish_reason,
            )

        try:
            value = json.loads(content)
        except json.JSONDecodeError as strict_error:
            # Some compatible providers append a short explanation after an
            # otherwise complete JSON object. Accept only an object decoded
            # from the beginning; never repair or invent truncated JSON.
            try:
                value, end = json.JSONDecoder().raw_decode(content)
            except json.JSONDecodeError:
                raise LLMResponseError(
                    "LLM returned invalid JSON "
                    f"(line {strict_error.lineno}, column {strict_error.colno})",
                    finish_reason=finish_reason,
                ) from strict_error

            trailing = content[end:].strip()
            if trailing:
                if _contains_additional_json_container(trailing):
                    raise LLMResponseError(
                        "LLM returned multiple JSON values",
                        finish_reason=finish_reason,
                    )
                logger.warning("Ignoring text after a complete LLM JSON object")

        if not isinstance(value, dict):
            raise LLMResponseError(
                "LLM JSON response must be a top-level JSON object",
                finish_reason=finish_reason,
            )

        return value
