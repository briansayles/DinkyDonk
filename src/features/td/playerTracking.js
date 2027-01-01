/*
 * Copyright © 2026 Brian Sayles
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export function isNamedParticipant(participant) {
  return Boolean(participant?.playerId && participant?.name?.trim());
}

export function parsePlayerNames(value, startingPlayerNumber = 1) {
  let nextPlayerNumber = startingPlayerNumber;
  const bulkMatch = /^\+(\d+)$/.exec(value.trim());
  if (bulkMatch) {
    const count = Number(bulkMatch[1]);
    return Array.from({ length: count }, () => `Player ${nextPlayerNumber++}`);
  }
  return value
    .split(";")
    .map((name) => {
      const trimmed = name.trim();
      return trimmed || `Player ${nextPlayerNumber++}`;
    });
}

export function entriesForPlayer(entries, playerId) {
  return (entries ?? []).filter((entry) => entry.playerId === playerId);
}

export function resizePlayerEntries(entries, player, count, timestamp) {
  const existing = entriesForPlayer(entries, player.playerId);
  const other = (entries ?? []).filter((entry) => entry.playerId !== player.playerId);
  if (count <= existing.length) return [...other, ...existing.slice(0, count)];
  return [
    ...other,
    ...existing,
    ...Array.from({ length: count - existing.length }, () => ({
      playerId: player.playerId,
      name: player.name.trim(),
      timestamp,
    })),
  ];
}

export function getTrackedPlayerRows(tournament) {
  return (tournament?.buyins ?? []).filter(isNamedParticipant).map((buyin) => ({
    ...buyin,
    tableNumber: buyin.tableNumber ?? null,
    seatNumber: buyin.seatNumber ?? null,
    seatLocked: Boolean(buyin.seatLocked),
    rebuyCount: entriesForPlayer(tournament.rebuys, buyin.playerId).length,
    addonCount: entriesForPlayer(tournament.addons, buyin.playerId).length,
    bountyCount: entriesForPlayer(tournament.bounties, buyin.playerId).length,
    bustout: entriesForPlayer(tournament.bustouts, buyin.playerId)[0] ?? null,
  })).sort((first, second) => {
    if (Boolean(first.bustout) !== Boolean(second.bustout)) {
      return first.bustout ? 1 : -1;
    }
    if (first.bustout && second.bustout) {
      const firstPlace = Number(first.bustout.place);
      const secondPlace = Number(second.bustout.place);
      if (Number.isInteger(firstPlace) && Number.isInteger(secondPlace)) {
        return firstPlace - secondPlace;
      }
      if (Number.isInteger(firstPlace) !== Number.isInteger(secondPlace)) {
        return Number.isInteger(firstPlace) ? -1 : 1;
      }
      return Number(second.bustout.timestamp ?? 0) -
        Number(first.bustout.timestamp ?? 0);
    }
    const firstSeated = first.tableNumber != null && first.seatNumber != null;
    const secondSeated = second.tableNumber != null && second.seatNumber != null;
    if (firstSeated !== secondSeated) return firstSeated ? -1 : 1;
    if (firstSeated) {
      return first.tableNumber - second.tableNumber ||
        first.seatNumber - second.seatNumber ||
        first.timestamp - second.timestamp;
    }
    return first.timestamp - second.timestamp;
  });
}

export function getPlayerDisplayRows(tournament, maxPlayersPerTable, sortMode = "table") {
  const players = getTrackedPlayerRows(tournament);
  if (sortMode === "entry") {
    return [...players].sort((first, second) =>
      Boolean(first.bustout) - Boolean(second.bustout) ||
      Number(first.timestamp ?? 0) - Number(second.timestamp ?? 0)
    );
  }
  if (sortMode === "name") {
    return [...players].sort((first, second) =>
      Boolean(first.bustout) - Boolean(second.bustout) ||
      first.name.localeCompare(second.name, undefined, { sensitivity: "base" }) ||
      Number(first.timestamp ?? 0) - Number(second.timestamp ?? 0)
    );
  }
  const active = players.filter((player) => !player.bustout);
  const seatingIsAssigned = active.length > 0 &&
    active.every((player) =>
      player.tableNumber != null && player.seatNumber != null
    );
  if (!seatingIsAssigned) return players;
  const capacity = Math.max(1, Math.floor(Number(maxPlayersPerTable) || 9));
  const activeTableNumbers = [...new Set(active
    .map((player) => Number(player.tableNumber))
  )].sort((first, second) => first - second);
  const seated = activeTableNumbers.flatMap((tableNumber) =>
    Array.from({ length: capacity }, (_, index) => {
      const seatNumber = index + 1;
      return active.find((player) =>
        Number(player.tableNumber) === tableNumber &&
        Number(player.seatNumber) === seatNumber
      ) ?? {
        playerId: `vacant:${tableNumber}:${seatNumber}`,
        vacant: true,
        tableNumber,
        seatNumber,
      };
    })
  );
  return [...seated, ...players.filter((player) => player.bustout)];
}

export function getTableImbalance(tournament, unbalancedTableNumber, random = Math.random) {
  const counts = new Map();
  const players = getTrackedPlayerRows(tournament);
  for (const player of players) {
    if (player.bustout || player.tableNumber == null || player.seatNumber == null) continue;
    const tableNumber = Number(player.tableNumber);
    if (!Number.isInteger(tableNumber) || tableNumber < 1) continue;
    counts.set(tableNumber, (counts.get(tableNumber) ?? 0) + 1);
  }
  const tables = [...counts]
    .sort(([first], [second]) => first - second)
    .map(([tableNumber, count]) => ({ tableNumber, count }));
  if (tables.length < 2) return null;
  const lowestCount = Math.min(...tables.map((table) => table.count));
  const highestCount = Math.max(...tables.map((table) => table.count));
  if (highestCount - lowestCount <= 1) return null;
  const requestedTableNumber = Number(unbalancedTableNumber);
  const target = tables.find((table) =>
    Number.isInteger(requestedTableNumber) &&
    table.tableNumber === requestedTableNumber
  ) ?? tables.find((table) => table.count === lowestCount);
  const lastTableNumber = Math.max(...tables.map((table) => table.tableNumber));
  const candidates = tables
    .filter((table) =>
      table.tableNumber !== target.tableNumber &&
      table.count === highestCount &&
      table.count > target.count + 1
    )
    .map((table) => ({
      ...table,
      distance: Math.min(
        Math.abs(table.tableNumber - target.tableNumber),
        lastTableNumber - Math.abs(table.tableNumber - target.tableNumber),
      ),
    }));
  if (!candidates.length) return { tables, lowestCount, highestCount, targetTableNumber: target.tableNumber };
  const nearestDistance = Math.min(...candidates.map((table) => table.distance));
  const nearest = candidates.filter((table) => table.distance === nearestDistance);
  const suggestedFrom = nearest[Math.floor(random() * nearest.length)];
  return {
    tables,
    lowestCount,
    highestCount,
    targetTableNumber: target.tableNumber,
    suggestedFromTableNumber: suggestedFrom.tableNumber,
  };
}

export function getMostRecentlyVacatedSeat(tournament) {
  const players = getTrackedPlayerRows(tournament);
  const activePlayers = players
    .filter((player) => !player.bustout &&
      player.tableNumber != null && player.seatNumber != null
    );
  const activeTables = new Set(activePlayers.map((player) =>
    Number(player.tableNumber)
  ));
  const occupied = new Set(activePlayers
    .map((player) => `${player.tableNumber}:${player.seatNumber}`)
  );
  return players
    .filter((player) => player.bustout &&
      player.tableNumber != null &&
      player.seatNumber != null &&
      activeTables.has(Number(player.tableNumber)) &&
      !occupied.has(`${player.tableNumber}:${player.seatNumber}`)
    )
    .sort((first, second) =>
      Number(second.bustout.timestamp ?? 0) - Number(first.bustout.timestamp ?? 0)
    )[0] ?? null;
}

export function getTableBreakInfo(tournament, maxPlayersPerTable) {
  const capacity = Math.max(1, Math.floor(Number(maxPlayersPerTable) || 9));
  const active = getTrackedPlayerRows(tournament)
    .filter((player) => !player.bustout);
  const counts = new Map();
  for (const player of active) {
    if (player.tableNumber == null || player.seatNumber == null) continue;
    const tableNumber = Number(player.tableNumber);
    if (Number.isInteger(tableNumber) && tableNumber > 0) {
      counts.set(tableNumber, (counts.get(tableNumber) ?? 0) + 1);
    }
  }
  const tables = [...counts]
    .sort(([first], [second]) => first - second)
    .map(([tableNumber, count]) => ({ tableNumber, count }));
  const requiredTableCount = Math.ceil(active.length / capacity);
  const fewestPlayers = tables.length
    ? Math.min(...tables.map((table) => table.count))
    : 0;
  const candidateTableNumbers = tables
    .filter((table) => table.count === fewestPlayers)
    .map((table) => table.tableNumber);
  return {
    canBreak: active.length > 0 &&
      tables.length > requiredTableCount,
    tables,
    requiredTableCount,
    candidateTableNumbers: candidateTableNumbers.length
      ? [Math.max(...candidateTableNumbers)]
      : [],
  };
}

export function getLockedPlayersAtTable(players, tableNumber) {
  return players.filter((player) =>
    !player.bustout &&
    player.seatLocked &&
    Number(player.tableNumber) === Number(tableNumber)
  );
}

export function breakTrackedPlayerTable(
  players,
  tableNumber,
  maxPlayersPerTable,
  random = Math.random,
) {
  const capacity = Math.max(1, Math.floor(Number(maxPlayersPerTable) || 9));
  const selectedTableNumber = Number(tableNumber);
  const active = players.filter((player) => !player.bustout);
  const breaking = active.filter((player) =>
    Number(player.tableNumber) === selectedTableNumber
  );
  if (!breaking.length) {
    throw new Error(`Table ${selectedTableNumber} has no active players.`);
  }
  const tableNumbers = [...new Set(active
    .filter((player) =>
      player.tableNumber != null && Number(player.tableNumber) !== selectedTableNumber
    )
    .map((player) => Number(player.tableNumber))
  )].sort((first, second) => first - second);
  const occupied = new Set(active
    .filter((player) => Number(player.tableNumber) !== selectedTableNumber)
    .filter((player) => player.tableNumber != null && player.seatNumber != null)
    .map((player) => `${Number(player.tableNumber)}:${Number(player.seatNumber)}`)
  );
  const available = tableNumbers.flatMap((otherTableNumber) =>
    Array.from({ length: capacity }, (_, index) => ({
      tableNumber: otherTableNumber,
      seatNumber: index + 1,
    })).filter((seat) => !occupied.has(`${seat.tableNumber}:${seat.seatNumber}`))
  );
  if (breaking.length > available.length) {
    throw new Error(
      `Table ${selectedTableNumber} has ${breaking.length} players, but the other tables have only ${available.length} available seats.`,
    );
  }
  const shuffledPlayers = [...breaking];
  const shuffledSeats = [...available];
  for (const items of [shuffledPlayers, shuffledSeats]) {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const other = Math.floor(random() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
  }
  const assignments = new Map(shuffledPlayers.map((player, index) => [
    player.playerId,
    shuffledSeats[index],
  ]));
  return players.map((player) => {
    const assignment = assignments.get(player.playerId);
    return assignment
      ? { ...player, ...assignment, seatLocked: false }
      : player;
  });
}

export function getLockedSeatingConflicts(players, maxPlayersPerTable) {
  const capacity = Math.max(1, Math.floor(Number(maxPlayersPerTable) || 9));
  const active = players.filter((player) => !player.bustout);
  const tableCount = Math.ceil(active.length / capacity);
  const baseSize = Math.floor(active.length / tableCount);
  const largerTables = active.length % tableCount;
  const positionKeys = new Set();
  for (let tableNumber = 1; tableNumber <= tableCount; tableNumber += 1) {
    const tableSize = baseSize + (tableNumber <= largerTables ? 1 : 0);
    for (let seatNumber = 1; seatNumber <= tableSize; seatNumber += 1) {
      positionKeys.add(`${tableNumber}:${seatNumber}`);
    }
  }
  const locked = active.filter((player) => player.seatLocked);
  const lockCounts = new Map();
  for (const player of locked) {
    const key = `${Number(player.tableNumber)}:${Number(player.seatNumber)}`;
    lockCounts.set(key, (lockCounts.get(key) ?? 0) + 1);
  }
  return locked.filter((player) => {
    const key = `${Number(player.tableNumber)}:${Number(player.seatNumber)}`;
    return !positionKeys.has(key) || (lockCounts.get(key) ?? 0) > 1;
  });
}

export function generateTrackedPlayerSeating(
  players,
  maxPlayersPerTable,
  random = Math.random,
) {
  const capacity = Math.max(1, Math.floor(Number(maxPlayersPerTable) || 9));
  const active = players.filter((player) => !player.bustout);
  if (!active.length) return [];
  const tableCount = Math.ceil(active.length / capacity);
  const baseSize = Math.floor(active.length / tableCount);
  const largerTables = active.length % tableCount;
  const positions = Array.from({ length: active.length }, (_, index) => {
    let table = 1;
    let offset = index;
    for (let candidate = 1; candidate <= tableCount; candidate += 1) {
      const size = baseSize + (candidate <= largerTables ? 1 : 0);
      if (offset < size) return { tableNumber: candidate, seatNumber: offset + 1 };
      offset -= size;
      table += 1;
    }
    return { tableNumber: table, seatNumber: 1 };
  });
  const occupied = new Set();
  const locked = new Map();
  for (const player of active.filter((item) => item.seatLocked)) {
    if (player.tableNumber == null || player.seatNumber == null) {
      throw new Error(`Assign a table and seat to locked player "${player.name}".`);
    }
    const key = `${player.tableNumber}:${player.seatNumber}`;
    if (player.tableNumber < 1 || player.tableNumber > tableCount ||
        player.seatNumber < 1 || player.seatNumber > capacity || occupied.has(key)) {
      throw new Error(`Locked seating for "${player.name}" is invalid or duplicated.`);
    }
    if (!positions.some((position) =>
      position.tableNumber === player.tableNumber && position.seatNumber === player.seatNumber
    )) {
      throw new Error(`Locked seating for "${player.name}" does not fit the current table layout.`);
    }
    occupied.add(key);
    locked.set(player.playerId, player);
  }
  const available = positions.filter((position) =>
    !occupied.has(`${position.tableNumber}:${position.seatNumber}`)
  );
  const unlocked = active.filter((player) => !locked.has(player.playerId));
  for (let index = unlocked.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * index);
    [unlocked[index], unlocked[other]] = [unlocked[other], unlocked[index]];
  }
  const assignments = new Map(
    unlocked.map((player, index) => [player.playerId, available[index]]),
  );
  return active.map((player) =>
    locked.has(player.playerId)
      ? player
      : { ...player, ...assignments.get(player.playerId) }
  );
}
