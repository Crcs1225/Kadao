import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Choice, Choices } from "./choices";

const classOf = (html: string) => /role="radio"[^>]*class="([^"]*)"|class="([^"]*)"[^>]*role="radio"/.exec(html)!.slice(1).find(Boolean)!.split(/\s+/);

describe("Choice", () => {
  it("keeps the color a plain choice sets for itself when it is chosen", () => {
    const names = classOf(renderToStaticMarkup(<Choices value="a"><Choice plain value="a" className="bg-primary text-white">A</Choice></Choices>));
    expect(names).toEqual(expect.arrayContaining(["bg-primary", "text-white"]));
    expect(names.filter((n) => /^(data-\[state=on\]|hover):(bg|text)-/.test(n))).toEqual([]);
  });

  it("is solid blue when chosen without its own style", () => {
    expect(classOf(renderToStaticMarkup(<Choices value="a"><Choice value="a">A</Choice></Choices>))).toEqual(expect.arrayContaining(["data-[state=on]:bg-primary", "data-[state=on]:text-white"]));
  });
});
