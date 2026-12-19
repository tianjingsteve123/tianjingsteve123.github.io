// Drawing primitives for 320 × 168 course illustrations. Text coordinates are centered vertically.
const colors = {
  panel:'#1a355d', edge:'#537397', blue:'#87b8ff', mint:'#76ecd2', gold:'#ffcd88',
  muted:'#b8cdeb', white:'#f4f8ff', ink:'#0c2344', none:'none'
};
const paint = key => colors[key] || key;
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

export function box(x,y,w,h,fill='panel',stroke='edge',radius=5) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${paint(fill)}" stroke="${paint(stroke)}"/>`;
}
export function line(x1,y1,x2,y2,color='edge',width=1.5,dashed=false) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${paint(color)}" stroke-width="${width}"${dashed?' stroke-dasharray="4 4"':''}/>`;
}
export function dot(x,y,r,fill='mint') {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${paint(fill)}"/>`;
}
export function path(d,color='edge',width=1.5,fill='none') {
  return `<path d="${d}" stroke="${paint(color)}" stroke-width="${width}" fill="${paint(fill)}" stroke-linejoin="round"/>`;
}
export function arrow(x1,y1,x2,y2,color='muted') {
  const angle = Math.atan2(y2-y1,x2-x1)*180/Math.PI;
  return line(x1,y1,x2,y2,color)+`<path d="M-6 -3.5 L0 0 L-6 3.5" transform="translate(${x2} ${y2}) rotate(${angle})" fill="none" stroke="${paint(color)}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
}
export function txt(x,y,text,color='white',size=14,anchor='middle',weight=550) {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" dy=".345em" fill="${paint(color)}" font-family="-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif" font-size="${size}" font-weight="${weight}">${escapeText(text)}</text>`;
}
