"use strict";
const openingTab=initialParams.get("tab")||(initialParams.has("case")?"structures":"compare");
setTab(openingTab,initialParams.get("case"));
