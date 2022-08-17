

<p align="center">
    <img style="margin: 0 auto" width="500" src="./assets/logo.svg" />
</p>
<h2 align="center" >The simple and fast css-in-js solution</h2>
	
`polyph` is a css-in-js solution designed to be small, typesafe and fast. polyph is designed for developers using a component driven ui system (react/vue/svelte/web components) and use atomic styling principals to keep costs low.
	
`polyph` is primarily a runtime css-in-js solution, but due to the performance cost of runtime styling solutions this can sometimes put developers off from using them, because of this great care is taken to improve performance and reduce the runtime footprint, such as value caching and atomic styles values.

While `polyph` is currently runtime only there are plans to add build time macro functionalities.


## examples

### `createStyles`

```typescript
import { createStyles } from 'polyph'
import { html , render } from 'lit-html'

const classes = createStyles({
    button: {
        background: "indigo",
        color: "white",
        border: "none",
        borderRadius: "6px",
        padding: "8px 20px",
        animation: "transform 2s ease",
        transform: (props)=>`scaleY(${props.width})`
    }
    }, 
    {
        width: 1
    })


function handleClick(){
    classes.update({width: 2})
}


render(html`
    <button class="${classes.button}">click</button>
`, document.body)

```


### `css`

```typescript
import { css, updateWith } from 'polyph'
import { html , render } from 'lit-html'

const variable = 10

const classes = css`   
        background: indigo;
        color: white;
        border: none;
        borderRadius: 6px;
        padding: 8px 20px;
        margin: ${variable}px;
`


render(html`
    <button class="${classes}">click</button>
`, document.body)

```