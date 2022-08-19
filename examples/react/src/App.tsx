import { createStyles } from 'polyph'
import { useEffect, useMemo, useState } from 'react'
import reactLogo from './assets/react.svg'
import './App.css'

function createUseStyles(styles: any, defaultProps: any) {
  const classes = createStyles(styles, defaultProps)

  return (props?: any) => {
    const p = useMemo(() => props, [props])

    useEffect(() => {
      classes.update(p)
    })

    return classes
  }
}

const useStyles = createUseStyles({
  bg: {
    padding: '40px',
    borderRadius: '8px',
    opacity: 0.4,
    background: (props: any) => props.color,
  },
}, { color: 'red' })

function App() {
  const [count, setCount] = useState(0)

  const classes = useStyles({ color: count % 2 === 0 ? 'red' : 'blue' })

  return (
    <div className="App">
      <div className={classes.bg}>
        <a href="https://vitejs.dev" target="_blank" rel="noreferrer">
          <img src="/vite.svg" className="logo" alt="Vite logo" />
        </a>
        <a href="https://reactjs.org" target="_blank" rel="noreferrer">
          <img src={reactLogo} className={ ' react'} alt="React logo" />
        </a>
      </div>
      <h1>Vite + React</h1>
      <div className="card">
        <button onClick={() => setCount(count => count + 1)}>
          count is {count}
        </button>
        <p>
          Edit <code>src/App.tsx</code> and save to test HMR
        </p>
      </div>
      <p className="read-the-docs">
        Click on the Vite and React logos to learn more
      </p>
    </div>
  )
}

export default App
