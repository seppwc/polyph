import { createStyles } from 'polyph'

const classes = createStyles({
  button: {
    padding: '8px 20px',
    color: 'white',
    border: 'none',
    background: (props: any) => props.color,
  },
}, {
  color: 'indigo',
})

export function setupCounter(element: HTMLButtonElement) {
  let counter = 0

  element.classList.add(...classes.button.split(' '))

  const setCounter = (count: number) => {
    counter = count
    element.innerHTML = `count is ${counter}`
    classes.update({ color: counter % 2 === 0 ? 'coral' : 'seagreen' })
  }
  element.addEventListener('click', () => setCounter(++counter))
  setCounter(0)
}
