import ReactDOM from "react-dom/client";
import "../../lib/i18n";
import "./tokens.css";
import "./popup.css";
import App from "./App";

if (location.hash) document.documentElement.classList.add("windowed");
document.documentElement.dataset.theme = localStorage.getItem("bombyx.wallet.theme") === "dark" ? "dark" : "light";
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
