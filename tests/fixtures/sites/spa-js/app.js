// Spec 22: this site is built entirely in the browser. The server sends an empty shell.
const pages = {
  "/": { title: "Rendered home page of the JavaScript fixture site", links: ["/a", "/b"] },
  "/a": { title: "Rendered page A of the JavaScript fixture site", links: ["/"] },
  "/b": { title: "Rendered page B of the JavaScript fixture site", links: ["/", "/missing-only-in-js"] },
};
const p = pages[location.pathname] ?? { title: "Not found", links: [] };
document.title = p.title;
const meta = document.createElement("meta");
meta.name = "description";
meta.content = "A page rendered by JavaScript in the browser, used to test that Agent Audit can see client-built sites properly.";
document.head.append(meta);
document.getElementById("root").innerHTML =
  "<h1>" + p.title + "</h1>" + p.links.map((l) => '<a href="' + l + '">' + l + "</a>").join(" ");
