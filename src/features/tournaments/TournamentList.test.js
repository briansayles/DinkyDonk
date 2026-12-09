import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import react from "@vitejs/plugin-react";

test("each tournament director button opens its own tournament and is disabled while saving", async () => {
  const server = await createServer({
    configFile: false,
    plugins: [react()],
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const { default: TournamentList } = await server.ssrLoadModule(
      "/src/features/tournaments/TournamentList.jsx",
    );
    const opened = [];
    const props = {
      tournaments: [
        { id: "one", name: "First", levels: [], chips: [] },
        { id: "two", name: "Second", levels: [], chips: [] },
      ],
      onOpenDirector: (id) => opened.push(id),
    };
    function findButtons(node, result = []) {
      if (Array.isArray(node)) {
        node.forEach((child) => findButtons(child, result));
      } else if (node?.props) {
        if (node.type === "button" && node.props.title === "Open tournament director") {
          result.push(node);
        }
        findButtons(node.props.children, result);
      }
      return result;
    }

    const list = TournamentList(props);
    const buttons = findButtons(list);
    const markup = renderToStaticMarkup(createElement(TournamentList, props));
    assert.deepEqual(buttons.map((button) => button.props["aria-label"]), [
      "Open tournament director for First",
      "Open tournament director for Second",
    ]);
    assert.match(markup, /class="tournament-card-action tournament-card-director-action"/);
    assert.match(markup, /<text[^>]*>Director<\/text>/);
    assert.doesNotMatch(markup, /title="Go to Timer"/);
    assert.match(markup, /title="View in browser"[^>]*>.*?d="M12 7v5l3 2"/s);
    buttons.forEach((button) => button.props.onClick());
    assert.deepEqual(opened, ["one", "two"]);
    assert.ok(findButtons(TournamentList({ ...props, saving: true }))
      .every((button) => button.props.disabled));
  } finally {
    await server.close();
  }
});
