import type {AppProps} from "next/app";
import "../app/styles.css";
import "../app/stitch.css";

export default function App({Component,pageProps}:AppProps){
  return <><a className="skip" href="#main">Skip to content</a><Component {...pageProps}/></>;
}
