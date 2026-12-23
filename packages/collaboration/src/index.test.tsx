import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import {
  CollaborationOverviewView,
  CollaborationOverviewTable,
  CollaborationOverviewTree,
  createCollaborationStore,
  loadCollaborationStore,
} from "@moritzbrantner/collaboration";

describe("@moritzbrantner/collaboration", () => {
  test("merges concurrent work sessions and rolls counts up the tree", () => {
    const timestamps = [
      "2026-04-16T09:00:00.000Z",
      "2026-04-16T09:01:00.000Z",
      "2026-04-16T09:02:00.000Z",
      "2026-04-16T09:03:00.000Z",
      "2026-04-16T09:04:00.000Z",
      "2026-04-16T09:05:00.000Z",
    ];
    const base = createCollaborationStore({
      actorId: "base-actor",
      now: () => timestamps.shift() ?? "2026-04-16T09:06:00.000Z",
    });

    base.addObject({ id: "project", kind: "folder", name: "Project" });
    base.addObject({ id: "brief", kind: "document", name: "Brief", parentId: "project" });
    base.addObject({ id: "specs", kind: "document", name: "Specs", parentId: "project" });
    base.upsertCollaborator({ displayName: "Alex", id: "alex" });
    base.upsertCollaborator({ displayName: "Sam", id: "sam" });

    const writer = base.fork("writer-actor");
    const reviewer = base.fork("reviewer-actor");

    writer.upsertSession({
      collaboratorId: "alex",
      id: "session-alex",
      objectIds: ["brief"],
      status: "active",
    });
    reviewer.upsertSession({
      collaboratorId: "sam",
      id: "session-sam",
      objectIds: ["specs"],
      status: "active",
    });

    base.merge(writer);
    base.merge(reviewer);

    const overview = base.overview();
    const project = overview.rows.find((row) => row.id === "project");
    const brief = overview.rows.find((row) => row.id === "brief");
    const specs = overview.rows.find((row) => row.id === "specs");

    expect(overview.summary.activeCollaboratorCount).toBe(2);
    expect(overview.summary.activeSessionCount).toBe(2);
    expect(project?.directActiveCollaboratorCount).toBe(0);
    expect(project?.totalActiveCollaboratorCount).toBe(2);
    expect(project?.totalActiveSessionCount).toBe(2);
    expect(
      brief?.directActiveCollaborators.map((collaborator) => collaborator.displayName),
    ).toEqual(["Alex"]);
    expect(
      specs?.directActiveCollaborators.map((collaborator) => collaborator.displayName),
    ).toEqual(["Sam"]);
  });

  test("applies incremental changes and restores from serialized state", () => {
    const origin = createCollaborationStore({
      actorId: "origin-actor",
      now: () => "2026-04-16T10:00:00.000Z",
    });

    origin.addObject({ id: "workspace", kind: "folder", name: "Workspace" });
    origin.addObject({
      id: "kanban",
      kind: "document",
      name: "Kanban",
      parentId: "workspace",
    });
    origin.upsertCollaborator({ displayName: "Lee", id: "lee" });

    const replica = origin.fork("replica-actor");
    const baselineHeads = origin.getHeads();

    replica.upsertSession({
      collaboratorId: "lee",
      id: "session-lee",
      objectIds: ["kanban"],
      status: "active",
    });

    origin.applyChanges(replica.getChangesSince(baselineHeads));

    const restored = loadCollaborationStore(origin.save(), {
      actorId: "restored-actor",
    });
    const kanban = restored.overview().rows.find((row) => row.id === "kanban");

    expect(kanban?.directActiveCollaboratorCount).toBe(1);
    expect(kanban?.directActiveCollaborators[0]?.displayName).toBe("Lee");
  });

  describe("after two peers moved folders into each other", () => {
    function mergeOpposingMoves() {
      const base = createCollaborationStore({
        actorId: "base-actor",
        now: () => "2026-04-16T10:00:00.000Z",
      });
      base.addObject({ id: "drafts", kind: "folder", name: "Drafts" });
      base.addObject({ id: "ideas", kind: "folder", name: "Ideas" });

      const left = base.fork("left-actor");
      const right = base.fork("right-actor");
      left.upsertObject({ id: "drafts", name: "Drafts", parentId: "ideas" });
      right.upsertObject({ id: "ideas", name: "Ideas", parentId: "drafts" });
      left.merge(right);
      right.merge(left);

      return { left, right };
    }

    test("keeps both folders in every peer's overview", () => {
      const { left, right } = mergeOpposingMoves();

      for (const store of [left, right]) {
        expect(store.overview().rows.map((row) => [row.id, row.depth, row.path])).toEqual([
          ["drafts", 0, "Drafts"],
          ["ideas", 1, "Drafts/Ideas"],
        ]);
      }
    });

    test("still accepts new children and lets a move repair the cycle", () => {
      const { left } = mergeOpposingMoves();

      left.addObject({ id: "note", kind: "document", name: "Note", parentId: "ideas" });
      left.upsertObject({ id: "ideas", name: "Ideas", parentId: null });

      expect(left.overview().rows.map((row) => row.path)).toEqual([
        "Ideas",
        "Ideas/Drafts",
        "Ideas/Note",
      ]);
    });

    test("removes one folder and moves the other to the top level", () => {
      const { left } = mergeOpposingMoves();

      left.removeObject("drafts");

      expect(left.getDocument().objects.ideas?.parentId).toBeNull();
      expect(left.overview().rows.map((row) => row.path)).toEqual(["Ideas"]);
    });
  });

  test("accepts readable actor ids where Buffer does not exist", () => {
    vi.stubGlobal("Buffer", undefined);

    try {
      expect(createCollaborationStore({ actorId: "Zoë" }).actorId).toBe("7a6fc3ab");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  test("renders table and tree overviews", () => {
    const store = createCollaborationStore({
      now: () => "2026-04-16T11:00:00.000Z",
    });

    store.addObject({ id: "team-space", kind: "folder", name: "Team Space" });
    store.addObject({
      id: "roadmap",
      kind: "document",
      name: "Roadmap",
      parentId: "team-space",
    });
    store.upsertCollaborator({ displayName: "Nina", id: "nina" });
    store.upsertSession({
      collaboratorId: "nina",
      id: "session-nina",
      objectIds: ["roadmap"],
      status: "active",
    });

    const overview = store.overview();
    render(
      <>
        <CollaborationOverviewTable overview={overview} />
        <CollaborationOverviewTree overview={overview} />
        <CollaborationOverviewView document={store} layout="table" />
      </>,
    );

    expect(screen.getAllByRole("table", { name: "Collaboration overview" })).toHaveLength(2);
    expect(screen.getByLabelText("Collaboration tree")).toBeTruthy();
    expect(screen.getAllByText("Roadmap").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Nina").length).toBeGreaterThan(0);
    expect(screen.getByText("(0 direct, 1 in subtree)")).toBeTruthy();
  });
});
