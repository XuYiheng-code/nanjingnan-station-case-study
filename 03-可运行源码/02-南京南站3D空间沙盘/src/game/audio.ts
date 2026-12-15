// Local synthesized ambience and event sounds; no external audio service is required.
export class StationAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambient: AudioBufferSourceNode | null = null;
  async unlock() {
    if (!this.context) {
      this.context = new AudioContext();
      this.master = this.context.createGain(); this.master.gain.value = 0.25; this.master.connect(this.context.destination);
      const buffer = this.context.createBuffer(1, this.context.sampleRate * 4, this.context.sampleRate);
      const data = buffer.getChannelData(0); let previous = 0;
      for (let i=0;i<data.length;i++) { const r=Math.sin(i*78.233+11)*43758.5453; previous=previous*0.97+((r-Math.floor(r))*2-1)*0.03; data[i]=previous*0.8; }
      this.ambient=this.context.createBufferSource();this.ambient.buffer=buffer;this.ambient.loop=true;
      const filter=this.context.createBiquadFilter();filter.type='lowpass';filter.frequency.value=600;
      this.ambient.connect(filter).connect(this.master);this.ambient.start();
    }
    if(this.context.state==='suspended')await this.context.resume();
  }
  setActive(active:boolean){if(this.master&&this.context)this.master.gain.setTargetAtTime(active?0.25:0,this.context.currentTime,0.06);}
  cue(kind:'confirm'|'message'|'warning'|'win'|'lose'){
    if(!this.context||!this.master)return;
    const frequencies={confirm:[660],message:[620,820],warning:[410,350],win:[520,660,780],lose:[400,310,240]}[kind];
    frequencies.forEach((f,i)=>{const ctx=this.context!,o=ctx.createOscillator(),g=ctx.createGain();const start=ctx.currentTime+i*0.14;o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(0,start);g.gain.linearRampToValueAtTime(0.18,start+0.012);g.gain.exponentialRampToValueAtTime(0.001,start+0.22);o.connect(g).connect(this.master!);o.start(start);o.stop(start+0.24);o.onended=()=>{o.disconnect();g.disconnect();};});
  }
  dispose(){this.ambient?.stop();void this.context?.close();this.context=null;this.master=null;}
}
