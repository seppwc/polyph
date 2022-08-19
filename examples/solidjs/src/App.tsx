/* eslint-disable react/no-unknown-property */

import type { Component } from 'solid-js'
import { createEffect, createSignal } from 'solid-js'

import { createStyles, css } from 'polyph'
import logo from '../../../assets/logo-simple.svg'
import styles from './App.module.css'

const classes = createStyles({
  bg: {

    display: 'flex',
    margin: '20px',
    minWidth: '80px',
    justifyContent: 'center',
    alignItems: 'center',
    border: 'none',
    borderRadius: '5px',
    boxShadow: '0 1px 2px rgba(255,255,255,0.2)',
    cursor: 'pointer',
    padding: '8px 20px',
    transformOrigin: '60% 20%',
    background: (props: any) => props.on ? 'teal' : '#FFEC43',
    color: (props: any) => props.on ? 'white' : 'black',

  },
}, {
  on: false,
})

const App: Component = () => {
  const [count, setCount] = createSignal(0)

  createEffect(() => {
    const on = !!(count() % 2)

    classes.update({ on })
  })

  return (
    <div class={styles.App}>
      <header class={styles.header}>
        <img src={logo} class={styles.logo} alt="logo" />

        <button onClick={() => setCount(prev => prev += 1)} class={classes.bg}>{count()}
    </button>
        <p>
          Edit <code>src/App.tsx</code> and save to reload
        </p>
        <a
          class={css`color: #FFEC43;`}
          href="https://github.com/solidjs/solid"
          target="_blank"
          rel="noopener noreferrer"
        >
          Learn Solid
        </a>
      </header>

    </div>
  )
}

export default App
