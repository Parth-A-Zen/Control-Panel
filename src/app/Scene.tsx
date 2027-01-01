const FRAME = { viewBox: '0 0 1600 1200', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': true } as const

/** The backdrop: flat layers, each a step lighter as it comes closer. Scrolling moves the near ones further. */
export function Scene() {
  return (
    <>
      <svg {...FRAME} className="scene moon">
        <circle className="moon-3" cx="1430" cy="130" r="250" />
        <circle className="moon-2" cx="1430" cy="130" r="165" />
        <circle className="moon-1" cx="1430" cy="130" r="85" />
      </svg>
      <svg {...FRAME} className="scene ridge"><path className="ridge-far" d="M0 640l120-90 70 45 130-150 80 80 60-40 150 130 110-95 90 70 140-190 95 105 65-50 130 140 120-100 90 60 150-110V1200H0z" /></svg>
      <svg {...FRAME} className="scene ridge"><path className="ridge-mid" d="M0 740l90-50 110 60 150-130 70 70 90-45 160 115 130-70 110 55 170-150 100 95 90-40 140 100 190-110V1200H0z" /></svg>
      <svg {...FRAME} className="scene ridge"><path className="ridge-near" d="M0 830l140-55 120 40 170-85 130 75 180-45 160 60 200-95 150 80 170-50 180 45V1200H0z" /></svg>
    </>
  )
}
