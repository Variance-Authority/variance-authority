import type { ReactNode } from "react";
import { Codegraph, CodeSearch, Oracles, Stryker, TraceDecay } from "./blog/code-figures";
import { Affected, Barrel, Shift, Testmon, Trace } from "./blog/run-figures";
import Attribution from "./Attribution";
import BetterTests from "./BetterTests";
import DiffReport from "./DiffReport";
import EverywhereAtOnce from "./EverywhereAtOnce";
import EvidenceMap from "./EvidenceMap";
import EvidenceSlices from "./EvidenceSlices";
import GreatData from "./GreatData";
import Journeys from "./Journeys";
import OwnFewerTests from "./OwnFewerTests";
import PresentationPaint from "./PresentationPaint";
import ReasoningLoop from "./ReasoningLoop";
import ReviewLoop from "./ReviewLoop";
import RuntimeEvidence from "./RuntimeEvidence";
import Since from "./Since";
import StoriesNotImports from "./StoriesNotImports";
import Subjects from "./Subjects";
import TestPurpose from "./TestPurpose";
import TestStory from "./TestStory";
import Variations from "./Variations";

const CAPTIONS: Record<string, string> = {
  "adjacent-possible":
    "Visual review is where Variance Authority starts. Every capability on the ring works from the same centre, and each one made the next cheaper to build.",
  tests:
    "The test proves that its codified path still holds. It cannot prove that nothing else changed.",
  "better-tests":
    "Keep reusable work and recorded evidence long enough to improve the next run.",
  "own-fewer-tests":
    "Count the decisions the suite can change, then keep the cheapest credible test for each one.",
  reasoning:
    "The useful result is either one action supported by the observation or a precise account of what evidence the next question needs.",
  "evidence-field":
    "One question chooses the evidence it needs. The result carries only the action and limit that evidence supports.",
  "great-data":
    "Selected runs renew the evidence that selected them. That record also supports distillation, fewer tests, visual review, and tools with other jobs.",
  start:
    "The existing host reaches the state. Observation, review, and acceptance add a durable comparison without taking that responsibility away.",
  surface:
    "The same observation model can address several kinds of subject without pretending they need the same retained evidence.",
  attribution:
    "A region is the start of the explanation: document and React evidence carry it to an owner and, where provenance exists, a source location.",
  variations:
    "Related subjects keep separate baselines while their cross-variant difference becomes evidence of its own.",
  composition:
    "The review keeps repeated causes together and leaves states with additional evidence open.",
  selecting:
    "Static reach explains what a change could affect; prior execution evidence names the tests that actually entered it.",
  instruments:
    "Independent readings stay independent, so an absent signal cannot be mistaken for an observed empty result.",
  presentation:
    "A focused report paints the repeated records and the relationship finding it measured. The overlay identifies evidence; it does not prescribe a design change.",
  "coverage-test-selection":
    "Five tests load the module and one ran the changed branch. The import graph selects all five; the execution record selects the one. The dashed test loaded the module and ran none of it.",
  journeys:
    "One decision is one mark, however many regions the run records for it. An arm that entered is lit, and the line that fell through is dashed.",
  "test-stories":
    "One test, drawn twice. File by file, with the code its journey says it ran marked, you still have to work out the order. As a test story, the same code is numbered in the order the test ran it: steps 3 to 5 run twice, and the branch at line 14 never runs.",
  codegraph:
    "The graph connects 160 test files to the method. In the recorded run, 68 of them ran it.",
  tracedecay:
    "Deleting the line changes what the record answers. The fact stays as it was until somebody rates or edits it.",
  "code-search":
    "A search that ranks words has little to rank when the question and the file share almost none.",
  "tanstack-oracles":
    "Each history passes the guard on the same side, so no law is ever checked on the other.",
  "argos-chromatic":
    "The two edits a person sees, and three rows that moved. The sizes are schematic.",
  "affected-tests":
    "Each tool draws its box around the same line. Everything that depends on the box is affected.",
  stryker:
    "A mutation score describes the code that exists. The bug was a condition that did not.",
  "pytest-testmon":
    "testmon selects tests one by one. variance named two whole test files, with 118 tests, for the same edit.",
  "vitest-changed":
    "Through a barrel, a test that needs one module is connected to all of them.",
  "playwright-trace":
    "The card, the markup and the URL are the same. The response is not.",
};

function Figure({ children, caption }: { children: ReactNode; caption: string }) {
  return (
    <figure className="doc-figure">
      {children}
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

export default function DocumentFigure({ slug }: { slug: string }) {
  switch (slug) {
    case "tests":
      return (
        <Figure caption={CAPTIONS.tests!}>
          <TestPurpose />
        </Figure>
      );
    case "better-tests":
      return (
        <Figure caption={CAPTIONS["better-tests"]!}>
          <BetterTests />
        </Figure>
      );
    case "own-fewer-tests":
      return (
        <Figure caption={CAPTIONS["own-fewer-tests"]!}>
          <OwnFewerTests />
        </Figure>
      );
    case "reasoning":
      return (
        <Figure caption={CAPTIONS.reasoning!}>
          <ReasoningLoop />
        </Figure>
      );
    case "evidence-field":
      return (
        <Figure caption={CAPTIONS["evidence-field"]!}>
          <EvidenceMap />
        </Figure>
      );
    case "great-data":
      return (
        <Figure caption={CAPTIONS["great-data"]!}>
          <GreatData />
        </Figure>
      );
    case "start":
      return (
        <Figure caption={CAPTIONS.start!}>
          <ReviewLoop />
        </Figure>
      );
    case "surface":
      return (
        <Figure caption={CAPTIONS.surface!}>
          <Subjects />
        </Figure>
      );
    case "attribution":
      return (
        <Figure caption={CAPTIONS.attribution!}>
          <Attribution />
        </Figure>
      );
    case "variations":
      return (
        <Figure caption={CAPTIONS.variations!}>
          <Variations />
        </Figure>
      );
    case "composition":
      return (
        <Figure caption={CAPTIONS.composition!}>
          <DiffReport />
        </Figure>
      );
    case "selecting":
      return (
        <Figure caption={CAPTIONS.selecting!}>
          <div className="grid gap-5 2xl:grid-cols-2 [&>*]:min-w-0">
            <Since />
            <RuntimeEvidence />
          </div>
        </Figure>
      );
    case "instruments":
      return (
        <Figure caption={CAPTIONS.instruments!}>
          <EvidenceSlices />
        </Figure>
      );
    case "presentation":
      return (
        <Figure caption={CAPTIONS.presentation!}>
          <PresentationPaint />
        </Figure>
      );
    case "journeys":
      return (
        <Figure caption={CAPTIONS.journeys!}>
          <Journeys />
        </Figure>
      );
    case "coverage-test-selection":
      return (
        <Figure caption={CAPTIONS["coverage-test-selection"]!}>
          <StoriesNotImports />
        </Figure>
      );
    case "test-stories":
      return (
        <Figure caption={CAPTIONS["test-stories"]!}>
          <TestStory />
        </Figure>
      );
    case "adjacent-possible":
      return (
        <Figure caption={CAPTIONS["adjacent-possible"]!}>
          <EverywhereAtOnce />
        </Figure>
      );
    case "codegraph":
      return (
        <Figure caption={CAPTIONS.codegraph!}>
          <div>
            <Codegraph />
          </div>
        </Figure>
      );
    case "tracedecay":
      return (
        <Figure caption={CAPTIONS.tracedecay!}>
          <div>
            <TraceDecay />
          </div>
        </Figure>
      );
    case "code-search":
      return (
        <Figure caption={CAPTIONS["code-search"]!}>
          <div>
            <CodeSearch />
          </div>
        </Figure>
      );
    case "tanstack-oracles":
      return (
        <Figure caption={CAPTIONS["tanstack-oracles"]!}>
          <div>
            <Oracles />
          </div>
        </Figure>
      );
    case "argos-chromatic":
      return (
        <Figure caption={CAPTIONS["argos-chromatic"]!}>
          <div>
            <Shift />
          </div>
        </Figure>
      );
    case "affected-tests":
      return (
        <Figure caption={CAPTIONS["affected-tests"]!}>
          <div>
            <Affected />
          </div>
        </Figure>
      );
    case "stryker":
      return (
        <Figure caption={CAPTIONS.stryker!}>
          <div>
            <Stryker />
          </div>
        </Figure>
      );
    case "pytest-testmon":
      return (
        <Figure caption={CAPTIONS["pytest-testmon"]!}>
          <div>
            <Testmon />
          </div>
        </Figure>
      );
    case "vitest-changed":
      return (
        <Figure caption={CAPTIONS["vitest-changed"]!}>
          <div>
            <Barrel />
          </div>
        </Figure>
      );
    case "playwright-trace":
      return (
        <Figure caption={CAPTIONS["playwright-trace"]!}>
          <div>
            <Trace />
          </div>
        </Figure>
      );
    default:
      return null;
  }
}
