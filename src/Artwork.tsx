import { useId } from "react";

// A small isometric drawing stays legible on the narrow two-column phone layout.
export function Artwork({ name, kind = "item" }: { name?: string; kind?: "item" | "places" | "plans" }) {
  const id = useId();
  const paint = (key: string) => `url(#${id}-${key})`;
  const wood = paint("wood"), metal = paint("metal");
  const stage = /教壇|ステージ|ひな壇/.test(name ?? "");
  const lectern = /教卓|演台|司会台/.test(name ?? "");
  const chair = /椅子|イス|いす|チェア/.test(name ?? "");
  const desk = /机|デスク|テーブル/.test(name ?? "");
  return <svg aria-hidden="true" className="artwork" viewBox="0 0 132 110" fill="none" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <linearGradient id={id+"-wood"} x1="0%" x2="92%" y1="0%" y2="80%">
        <stop stopColor="#ffdda0"/><stop offset="1" stopColor="#eaa359"/>
      </linearGradient>
      <linearGradient id={id+"-metal"}><stop stopColor="#435269"/><stop offset=".55" stopColor="#8595a8"/><stop offset="1" stopColor="#52657c"/></linearGradient>
      <linearGradient id={id+"-face"} x2="0%" y2="100%"><stop stopColor="#d69247"/><stop offset="1" stopColor="#ac5d2b"/></linearGradient>
    </defs>
    {kind === "plans" ? <g>
      {[28,14,0].map((y,i)=><g key={y} transform={`translate(0 ${y})`}>
        <path d="M11 39v5l48 30q4 2 8 0l52-28v-5L66 16Z" fill={i===2?"#aa2234":"#637188"}/>
        <path d="M14 36 64 10q3-1 6 1l47 26q5 3 0 6L66 70q-3 2-7 0L14 42q-5-3 0-6" fill={["#b8c3d4","#edf1fa","#f04356"][i]}/>
      </g>)}
      <path d="m36 37 34-17m-22 24 20-10" stroke="#fff" strokeWidth="4"/>
      <path d="m82 28 15 8-16 9-1-8-13-1Z" fill="#ffc5c8"/>
    </g> : kind === "places" ? <g>
      <path d="m6 63 32-24 29 7 26-13 31 30-36 27-29-6-26 13Z" fill="#abb9d1"/>
      <path d="m6 59 32-24 29 7 26-13 31 30-36 27-29-6-26 13Z" fill="#fff"/>
      <path d="m38 35 29 7-8 38-26 13Z" fill="#d0dded"/><path d="m93 29 31 30-36 27Z" fill="#dbe4ef"/>
      <path d="m21 65 36-9 32 13 21-17M37 45l6 15-12 19m39-17-14 11" stroke="#97accc" strokeWidth="2.5"/>
      <ellipse cx="68" cy="67" rx="14" ry="5" fill="#64799e" opacity=".21"/>
      <path d="M66 68C59 59 41 43 41 29a24 24 0 0 1 48 0c0 15-15 30-23 39" fill="#b01c34"/>
      <path d="M69 66C62 58 47 41 47 29a22 22 0 0 1 44 0c0 13-15 30-22 37" fill="#fb4958"/><circle cx="69" cy="29" r="9" fill="white"/>
    </g> : stage ? <g transform="translate(0 8)">
      <path d="M3 64 74 28l54 27-70 39Z" fill="#dce1e9"/>
      <path d="M10 48v18l45 24V72Z" fill="#9e562d"/><path d="M55 72v18l65-35V37Z" fill={paint("face")}/>
      <path d="M5 42v7l50 27v-7Z" fill="#bc733c"/><path d="M55 69v7l71-38v-7Z" fill="#d28341"/>
      <path d="M5 42 76 5l50 26-71 38Z" fill={wood}/>
      <path d="m16 48 70-37M26 53l70-37M36 59l71-37M46 64l71-37" stroke="#cc8942" strokeWidth="1.1"/>
      <path d="m7 42 48 26 69-37M16 36 75 6l12 6" stroke="#ffdfab" strokeWidth="1.6"/>
      <path d="m21 65 9 5m50 4 9-5m12-6 8-4" stroke="#713b22" strokeWidth="3"/>
    </g> : lectern ? <g>
      <path d="m12 77 56-27 54 26-57 32Z" fill="#dce1e9"/>
      <path d="M24 33v42l40 23V54Z" fill="#9f5329"/><path d="M64 54v44l44-23V29Z" fill={paint("face")}/>
      <path d="m68 58 36-20v34L68 91Z" fill="#e59851"/><path d="m68 58 36-20v4L71 60v29l-3 2Z" fill="#b86532"/>
      <path d="M22 70v8l42 24v-8Z" fill="#4a5361"/><path d="M64 94v8l46-25v-8Z" fill="#6c7987"/>
      <path d="M24 38 64 60l44-24V26l-84 4Z" fill="#743c25"/>
      <path d="M15 28v6l49 26v-6Z" fill="#b66a37"/><path d="M64 54v6l52-28v-6Z" fill="#d88744"/>
      <path d="M15 28 67 2l49 24-52 28Z" fill={wood}/><path d="m17 28 47 25 51-27" stroke="#ffdda4" strokeWidth="2"/>
      <path d="m41 29 20-10 18 9-20 11Z" fill="#b47e48"/><path d="m40 27 20-10 18 9-20 11Z" fill="#fffdf6"/><path d="m51 27 11-6m-6 9 8-4" stroke="#ccced3" strokeWidth="1.6"/>
    </g> : chair ? <g>
      <path d="m19 86 43-25 49 18-48 28Z" fill="#e2e6ec"/>
      <path d="M34 47 27 86m42-24-5 38m35-55 4 36M62 50l4 16m-35 4 34 18 37-20" stroke="#526378" strokeWidth="5"/>
      <path d="M35 48 28 86m42-24-5 38m35-55 4 36" stroke="#a3b3c3" strokeWidth="1.5"/>
      <path d="M34 47v6l34 19 32-19v-6Z" fill="#4a596d"/>
      <path d="m28 46 37-19 40 19v5L70 71 28 51Z" fill="#a75e32"/><path d="m28 46 37-19 40 19-35 20Z" fill={wood}/>
      <path d="M63 36 60 6m39 47-4-30" stroke="#52647c" strokeWidth="5"/>
      <path d="M55 6 60 3l44 21v22l-5 3-44-22Z" fill="#b36b39"/>
      <path d="m55 6 44 21v22L55 27Z" fill={wood}/><path d="m55 6 44 21 5-3" stroke="#ffdc9b" strokeWidth="1.7"/>
      <path d="m27 85 0 2m37 12v2m39-21v2" stroke="#283449" strokeWidth="6"/>
    </g> : desk ? <g>
      <path d="M9 81 63 54l60 22-56 31Z" fill="#dfe5ed"/>
      <path d="M20 36v45m46-22v42m45-69v46M65 20v40" stroke={metal} strokeWidth="5"/>
      <path d="M20 77v4m46 16v4m45-27v4" stroke="#293b51" strokeWidth="6"/>
      <path d="m20 65 46 23 45-24M22 46l44 24 43-25" stroke="#77899e" strokeWidth="3"/>
      <path d="M18 35v14l48 25V60Z" fill="#536477"/><path d="M66 60v14l48-26V34Z" fill="#798a9b"/>
      <path d="M8 33v6l58 30v-6Z" fill="#ad6130"/><path d="M66 63v6l57-31v-6Z" fill="#dc8f43"/>
      <path d="M8 33 65 4l58 28-57 31Z" fill={wood}/><path d="M10 33 66 62l55-30" stroke="#ffdc95" strokeWidth="2"/>
      <path d="m72 20 27 13" stroke="#d28942" strokeWidth="3"/>
    </g> : <g>
      <path d="M11 79 62 48l58 32-51 29Z" fill="#dce1e9"/>
      <path d="M19 31v48l47 24V55Z" fill="#c5804b"/><path d="M66 55v48l47-25V30Z" fill="#e6a55b"/>
      <path d="M19 31 65 7l48 23-47 25Z" fill={wood}/>
      <path d="m36 22 11-6 48 24v15l-11 6V46Z" fill="#fff0bc"/><path d="m25 55 17 9v12l-17-9Z" fill="#fff7e8"/>
    </g>}
  </svg>;
}
