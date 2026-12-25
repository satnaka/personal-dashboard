import { memo, type CSSProperties } from "react";

// Keep a single, selectable formatted value for assistive technology. The
// decorative columns use generated content so copy and paste never includes
// intermediate digits. Positions are counted back from the decimal point.
export const NumberTicker = memo(function NumberTicker({value}:{value:string | number}):React.ReactNode {
  const text = String(value);
  if (/\b(SAR|PHP)\b/.test(text)) return <>{text.split(/\b(SAR|PHP)\b/).map((part,index) =>
    part === "SAR" || part === "PHP"
      ? <abbr className="currency-mark" key={index} title={part==="SAR" ? "Saudi Riyal" : "Philippine Peso"}>
          <span className="currency-code">{part}</span>
          {part==="SAR" ? <Riyal/> : <span aria-hidden="true" className="peso"/>}
        </abbr>
      : part && <NumberTicker key={index} value={part}/>)}</>;
  if (!/\d/.test(text)) return <>{text}</>;
  const point = text.indexOf(".");
  const anchor = point < 0 ? text.length : point;
  return <data className="ticker" value={text}>{text}<span aria-hidden="true" className="reels">
    {Array.from(text,(ch,i)=>/\d/.test(ch)
      ? <i key={i-anchor} style={{"--step":-Number(ch),"--delay":Math.min(i*40,280)+"ms"} as CSSProperties}/>
      : <i key={i-anchor} data-mark={ch}/>)}
  </span></data>;
});

// U+20C1 is absent from older system fonts. Geometry of the Saudi Central
// Bank mark: https://commons.wikimedia.org/wiki/File:Saudi_Riyal_Symbol.svg
function Riyal() {
  return <svg aria-hidden="true" viewBox="0 0 1124.14 1256.39" fill="currentColor">
    <path d="M699.62,1113.02h0c-20.06,44.48-33.32,92.75-38.4,143.37l424.51-90.24c20.06-44.47,33.31-92.75,38.4-143.37l-424.51,90.24Z"/>
    <path d="M1085.73,895.8c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.33v-135.2l292.27-62.11c20.06-44.47,33.32-92.75,38.4-143.37l-330.68,70.27V66.13c-50.67,28.45-95.67,66.32-132.25,110.99v403.35l-132.25,28.11V0c-50.67,28.44-95.67,66.32-132.25,110.99v525.69l-295.91,62.88c-20.06,44.47-33.33,92.75-38.42,143.37l334.33-71.05v170.26l-358.3,76.14c-20.06,44.47-33.32,92.75-38.4,143.37l375.04-79.7c30.53-6.35,56.77-24.4,73.83-49.24l68.78-101.97v-.02c7.14-10.55,11.3-23.27,11.3-36.97v-149.98l132.25-28.11v270.4l424.53-90.28Z"/>
  </svg>;
}

export const roll = (value:string | number) => <NumberTicker value={value}/>;
