/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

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
