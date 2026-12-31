import React, { memo } from 'react'

// Deterministic CSS scenery. No external assets, animation loop or tracking.
export default memo(function Night() {
  let seed = 7083
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const range = (baseline, height) => {
    let h = 0.52
    const pts = Array.from({ length: 351 }, (_, i) => {
      h = Math.min(0.98, Math.max(0.05, h + (rand() - 0.5) * 0.27))
      const p = i / 350
      const v = (0.41 * Math.sin(p * 25) + 0.19 * Math.sin(p * 58) + 0.25 * Math.sin(p * 9) + h) * height
      return (p * 100).toFixed(2) + '% ' + (baseline - v).toFixed(2) + '%'
    })
    return 'polygon(0 100%,' + pts.join(',') + ',100% 100%)'
  }
  const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
  return (
    <div className="sky" aria-hidden="true">
      <div className="stars">
        {list(200, (i) => (
          <i
            key={i}
            className={i % 19 === 0 ? 'spark' : ''}
            style={{
              left: rand() * 100 + '%',
              top: rand() * 74 + '%',
              opacity: 0.34 + 0.66 * rand(),
              width: (i % 19 === 0 ? 6 + rand() * 6 : 1 + rand() * 1.5) + 'px',
            }}
          />
        ))}
      </div>
      <i className="meteor" />
      <i className="meteor small" />
      <div className="luna" />
      {['far', 'middle', 'near'].map((v, i) => (
        <div key={v} className={'ridge ' + v} style={{ clipPath: range(74 + i * 3, 12 - i * 1.7) }} />
      ))}
      <div className="lake">
        {list(125, (i) => (
          <i
            key={i}
            style={{
              top: rand() * 92 + '%',
              left: 74 + (rand() - 0.5) * 16 + '%',
              opacity: rand() * 0.75,
              width: rand() * 4 + '%',
            }}
          />
        ))}
      </div>
      <div className="bank" />
      <div className="pines">
        {list(115, (i) => {
          const x = rand()
          return (
            <i
              key={i}
              style={{
                right: 17 * x - 2 + '%',
                bottom: 12 - 9 * x + '%',
                height: Math.pow(1 - x, 2) * rand() * 49 + 6 + '%',
              }}
            />
          )
        })}
      </div>
    </div>
  )
})
