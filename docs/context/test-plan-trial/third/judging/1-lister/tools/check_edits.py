"""Parse the edit catalogue in lists.txt and check every hunk against the UNEDITED projects.

Read-only: it opens source files and counts occurrences of each old text; it writes nothing.
Usage: python3 -I tools/check_edits.py lists.txt
Prints one line per edit; exits 1 if any old text does not occur exactly once.
"""
import os
import re
import sys

ROOTS = {
    "M": "../ufo",
    "S": "../xstate/packages/xstate-store",
    "T": "../floating/packages/react",
    "B": "../xyflow",
}


def parse(text):
    edits = []
    lines = text.split("\n")
    i = 0
    current = None
    while i < len(lines):
        line = lines[i]
        m = re.match(r"^EDIT (\S+)\s+(.*)$", line)
        if m:
            current = {"id": m.group(1), "file": m.group(2).strip(), "hunks": []}
            edits.append(current)
            i += 1
            continue
        if current is not None and line.startswith("file: "):
            current["file"] = line[len("file: "):].strip()
            i += 1
            continue
        if current is not None and line == "<<<old":
            j = lines.index(">>>new", i + 1)
            k = lines.index("<<<end", j + 1)
            old = "\n".join(lines[i + 1 : j])
            new = "\n".join(lines[j + 1 : k])
            current["hunks"].append({"file": current["file"], "old": old, "new": new})
            i = k + 1
            continue
        i += 1
    return edits


def main():
    here = os.path.dirname(os.path.abspath(sys.argv[1]))
    edits = parse(open(sys.argv[1], encoding="utf-8").read())
    bad = 0
    for edit in edits:
        project = edit["id"][1] if edit["id"].startswith("K") else edit["id"][0]
        root = os.path.join(here, ROOTS[project])
        notes = []
        for hunk in edit["hunks"]:
            path = os.path.join(root, hunk["file"])
            if not os.path.exists(path):
                notes.append(f"missing file {hunk['file']}")
                bad += 1
                continue
            count = open(path, encoding="utf-8").read().count(hunk["old"])
            if count != 1:
                notes.append(f"{hunk['file']}: old text found {count} times")
                bad += 1
        status = "ok" if not notes else "; ".join(notes)
        print(f"{edit['id']:4} {len(edit['hunks'])} hunk(s)  {status}")
    print(f"{len(edits)} edits, {bad} problem(s)")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
