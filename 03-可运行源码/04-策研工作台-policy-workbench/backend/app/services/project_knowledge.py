"""Project-scoped reference maps: document concepts, never case-fact graphs."""
from __future__ import annotations
import copy

MAP_FIELDS = ('id', 'name', 'created_at', 'review_status')
CONCEPT_FIELDS = ('name', 'description', 'source_quote', 'source_locator', 'source_id')
RELATION_FIELDS = ('source', 'target', 'relation', 'source_quote', 'source_locator', 'source_id')
SOURCE_FIELDS = ('id', 'filename', 'source_url', 'kind', 'created_at', 'characters')


def scoped_maps(maps, entries):
    """Strip unrelated sources and owner/internal fields, including partial maps."""
    source_ids = {e['source_id'] for e in entries if isinstance(e.get('source_id'), str) and e['source_id']}
    result = []
    seen = set()
    for mapping in maps:
        concepts = [{k: copy.deepcopy(c[k]) for k in CONCEPT_FIELDS if k in c}
                    for c in mapping.get('concepts', []) if isinstance(c, dict) and c.get('source_id') in source_ids]
        if not concepts:
            continue
        names = {c.get('name') for c in concepts}
        relations = [{k: copy.deepcopy(r[k]) for k in RELATION_FIELDS if k in r}
                     for r in mapping.get('relations', []) if isinstance(r, dict) and r.get('source_id') in source_ids
                     and r.get('source') in names and r.get('target') in names]
        value = {k: copy.deepcopy(mapping[k]) for k in MAP_FIELDS if k in mapping}
        value.update(concepts=concepts, relations=relations,
                     sources=[{k: copy.deepcopy(s[k]) for k in SOURCE_FIELDS if k in s}
                              for s in mapping.get('sources', []) if isinstance(s, dict) and s.get('id') in source_ids],
                     meaning='reference_knowledge', case_fact=False)
        # A frozen copy takes precedence over an owner map of the same identifier.
        identity = value.get('id')
        if identity and identity in seen:
            continue
        seen.add(identity)
        result.append(value)
    return result


def without_workspace(value):
    """Public reference records retain source evidence but no workspace ownership."""
    if isinstance(value, dict):
        return {k: without_workspace(v) for k, v in value.items() if k != 'workspace_id'}
    if isinstance(value, list):
        return [without_workspace(v) for v in value]
    return copy.deepcopy(value)


def remap_sources(value, identifiers):
    if isinstance(value, dict):
        return {key: identifiers.get(item, item) if key in {'source_id', 'id'} and isinstance(item, str)
                else remap_sources(item, identifiers) for key, item in value.items()}
    if isinstance(value, list):
        return [remap_sources(item, identifiers) for item in value]
    return copy.deepcopy(value)
