import React from "react";
import ReactDOM from "react-dom/client";
import NetworkApp from "./NetworkApp";
import "../../App.css";
import "../tournaments/tournamentManager.css";
import "./networkApp.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <NetworkApp />
  </React.StrictMode>,
);
