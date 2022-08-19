import { useEffect, useState } from 'preact/hooks'
import { createStyles, css } from 'polyph'
import preactLogo from './assets/preact.svg'

const classes = createStyles({
  button: {
    background: (props: any) => props.color,
    color: 'white',
    padding: '8px 20px',
    borderRadius: '8px',
    border: 'none',
    cursor: 'pointer',
  },
}, {
  color: 'coral',
  on: true,
})

export function App() {
  const [count, setCount] = useState(0)

  useEffect(() => {
    classes.update({ color: count % 2 === 0 ? 'indigo' : 'coral', on: !!count })
  }, [count])

  return (
    <>
      <div className={css`
        background: green;
        padding: 20px;
        borderRadius: 8px;
      `}>

        <a href="https://vitejs.dev" target="_blank" rel="noreferrer">
          <img src="/vite.svg" className="logo" alt="Vite logo" />
        </a>
        <a href="https://preactjs.com" target="_blank" rel="noreferrer">
          <img src={preactLogo} className="logo preact" alt="Preact logo" />
        </a>
      </div>
      <h1>Vite + Preact</h1>
      <div className="card">
        <button className={classes.button} onClick={() => setCount(count => count + 1)}>
          count is {count}
        </button>
        <p>
          Edit <code>src/app.tsx</code> and save to test HMR
        </p>
      </div>
      <p className="read-the-docs">
        Click on the Vite and Preact logos to learn more
      </p>
    </>
  )
}
