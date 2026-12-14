/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

import { useEffect, useRef } from "react";
import { formatPayoutMessage } from "./mysteryBountyMessage";
import "./mysteryBountyDialog.css";

export default function MysteryBountyDialog({ notifications, onDismiss }) {
  const dialogRef = useRef(null);
  const notification = notifications[0];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (notification && !dialog.open) dialog.showModal();
    if (!notification && dialog.open) dialog.close();
  }, [notification]);

  return <dialog
    ref={dialogRef}
    className="mystery-bounty-dialog"
    aria-labelledby="mystery-bounty-heading"
    onCancel={(event) => {
      event.preventDefault();
      onDismiss();
    }}
  >
    {notification && <>
      <h2 id="mystery-bounty-heading">{notification.kind === "prize" ? "Prize payout" : "Mystery bounty"}</h2>
      <p className="mystery-bounty-amount">{formatPayoutMessage(notification)}</p>
      <button type="button" onClick={onDismiss} autoFocus>
        {notifications.length > 1 ? "Next" : "OK"}
      </button>
    </>}
  </dialog>;
}
