// /about/: the opening's words and demo, on a page of their own that can always be gone back to.

import { openingView, runOpening } from "../opening/opening";
import { $ } from "../ui/dom";
import { render } from "../ui/html";

render(openingView("h1"), $("about"));
runOpening($("about"));
