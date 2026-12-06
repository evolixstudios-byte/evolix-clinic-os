"use client";
export default function ErrorPage({reset}:{reset:()=>void}){return <main id="main" className="simple"><h1>Page unavailable</h1><p>Try loading the page again.</p><button type="button" className="button primary" onClick={reset}>Try again</button></main>;}
