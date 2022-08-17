import { useEffect, useLayoutEffect, useState } from 'react'
import { createStyles } from 'polyph'
import reactLogo from './assets/react.svg'
import './App.css'

const NOOP = () => {}

function createUseStyles<T extends Record<string, any>>(styles: T, defaults?: any) {
  console.log('hi')
  return (props?: any) => {
    const [stylesResult, setStylesResult] = useState({} as Record<keyof T, string>)
    const [up, setup] = useState<(p?: any) => void>(NOOP)

    useLayoutEffect(() => {
      const { update, ...classes } = createStyles(styles, defaults)
      setStylesResult(classes as Record<keyof T, string>)
      setup(update)
    }, [])

    useEffect(() => {
      if (up && props)
        up(props)
    }, [props, up])

    return { ...stylesResult }
  }
}

const useStyles = createUseStyles({ bg: { background: (props: any) => props?.color || '' } }, { color: 'red' })

function App() {
  const [count, setCount] = useState(0)

  const classes = useStyles({ color: count % 2 === 0 ? 'red' : 'green' })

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
