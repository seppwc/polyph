// import './style.css'
import { createStyles, setup } from 'polyph'
import typescriptLogo from './typescript.svg'
import { setupCounter } from './counter'

setup({ debug: true })

const classes = createStyles({
  container: {
    background: 'indigo',
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    color: 'white',
  },
  logos: {
    display: 'flex',
    width: '200px',
    justifyContent: 'space-evenly',
    padding: '20px',
  },
}, {})

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <div class="${classes.container}">
  <div class="${classes.logos}">
    <a href="https://vitejs.dev" target="_blank">
      <img src="/vite.svg" class="logo" alt="Vite logo" />
    </a>
    <a href="https://www.typescriptlang.org/" target="_blank">
      <img src="${typescriptLogo}" class="logo vanilla" alt="TypeScript logo" />
    </a>
  </div>
    <h1>Vite + TypeScript</h1>
    <div class="card">
      <button id="counter" type="button"></button>
    </div>
    <p class="read-the-docs">
      Click on the Vite and TypeScript logos to learn more
    </p>
  </div>
`

setupCounter(document.querySelector<HTMLButtonElement>('#counter')!)
