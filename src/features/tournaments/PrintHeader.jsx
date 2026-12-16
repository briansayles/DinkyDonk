/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of DinkyDonk, free software licensed under the GNU Affero
 * General Public License, version 3 or (at your option) any later version.
 * It is distributed WITHOUT ANY WARRANTY. See the LICENSE file or
 * <https://www.gnu.org/licenses/agpl-3.0.html> for details.
 */

export default function PrintHeader({ logoRef, qrRef, tournamentName, subtitle }) {
  return <div className="print-repeating-header">
    <div className="print-heading">
      <div className="print-brand">
        <img ref={logoRef} src="/dinkydonk_logo_transparent_edges.png" alt="" />
        <strong>DinkyDonk</strong>
      </div>
      <h1>{tournamentName}</h1>
      <p>{subtitle}</p>
    </div>
    <div className="print-support">
      <span>DinkyDonk is Free and Open Source Software. Buy the Devloper a Coffee to say Thanks</span>
      <img ref={qrRef} src="/qr-code.png" alt="Buy Me a Coffee QR code" />
    </div>
  </div>;
}

export function PrintLayout({ children, ...headerProps }) {
  return <article className="tournament-print-sheet">
    <table className="print-layout" role="presentation">
      <thead><tr><td>
        <PrintHeader {...headerProps} />
      </td></tr></thead>
      <tbody><tr><td>{children}</td></tr></tbody>
    </table>
  </article>;
}
