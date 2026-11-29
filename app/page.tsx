import { readFileSync } from "node:fs";
import path from "node:path";
import Landing from "@/components/Landing";
import { Intro } from "@/components/Intro";

// the emblem inline, so the opening can draw it line by line
const EMBLEM = readFileSync(path.join(process.cwd(), "public/brand/emblem.svg"), "utf8");

export default function Home() {
  return (
    <>
      <Landing />
      <Intro svg={EMBLEM} />
    </>
  );
}
