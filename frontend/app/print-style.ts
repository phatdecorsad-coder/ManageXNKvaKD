export const printFont = '"Times New Roman","Liberation Serif",serif';
export const serifFonts = ['Regular','Bold','Italic','BoldItalic'].map(weight=>'LiberationSerif-'+weight+'.ttf');

export function printFontCss(origin:string) {
 return serifFonts.map((filename,i)=>
  `@font-face{font-family:"Liberation Serif";src:url("${origin}/fonts/${filename}") format("truetype");font-weight:${i%2?700:400};font-style:${i>=2?'italic':'normal'}}`
 ).join('');
}

export function applyPrintStyle(doc:Document,css:string) {
 doc.documentElement.lang='vi';
 const style=doc.createElement('style');
 style.textContent=printFontCss(window.location.origin)+css;
 doc.head.append(style);
}

export async function printWhenReady(popup:Window) {
 if(popup.closed)return;
 const doc=popup.document;
 doc.body.getBoundingClientRect();
 await Promise.all([doc.fonts.ready,...Array.from(doc.images).map(image=>image.decode().catch(()=>{}))]);
 if(!popup.closed){popup.focus();popup.print()}
}
