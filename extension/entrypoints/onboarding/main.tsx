import ReactDOM from "react-dom/client";
import "../../lib/i18n";
import "../popup/tokens.css";
import "./onboarding.css";
import { Onboarding } from "./Onboarding";

const theme = localStorage.getItem("bombyx.wallet.theme");
document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
ReactDOM.createRoot(document.getElementById("root")!).render(<Onboarding />);
