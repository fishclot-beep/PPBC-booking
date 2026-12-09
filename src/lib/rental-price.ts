export function rentalPrice(date:string,start:string,end:string,sport:string,court:string,kind:string):number|null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || start===end || !['basketball','badminton'].includes(sport) || !['seasonal','single'].includes(kind)) return null;
  if (sport==='basketball' && court==='half') return null;
  const base=new Date(date+'T00:00:00Z'); if(Number.isNaN(base.getTime())) return null;
  const minutes=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3));
  const from=minutes(start), to=minutes(end)+(end<start?1440:0); let total=0;
  for(let t=from;t<to;t++) {
    const day=new Date(base.getTime()+Math.floor(t/1440)*86400000).getUTCDay(), hour=Math.floor((t%1440)/60);
    const weekend=day===0||day===6;
    if(!weekend && (hour<8 || hour>=22)) return null;
    const peak=weekend||hour>=18;
    const rate=kind==='seasonal' ? (sport==='basketball'?(peak?1900:1500):(peak?400:300)) : (sport==='basketball'?(peak?2200:1700):(peak?500:400));
    total+=rate/60;
  }
  return Math.round(total*100)/100;
}
