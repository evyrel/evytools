import { test, expect } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { Volumes } from "../src/panels";
import { machine } from "../src/model";

test("read-only mount requires confirmation and cannot eject foreign mounts", () => {
  const uuid = "11111111-1111-1111-1111-111111111111";
  const disk = {
    id: "disk2",
    parent: "",
    physical: true,
    uuid: "",
    bytes: 1024,
    format: "GPT",
    mounted: false,
    smart: "",
    external: true,
    free: null,
    fs: "",
  };
  let requests = 0;
  const renderDisk = (mounted = false, owned: string[] = []) => {
    const disks = [
      disk,
      { ...disk, id: "disk2s1", parent: disk.id, format: "EFI", uuid, mounted },
    ];
    const scan = machine.parse({
      disks,
      cpu: "",
      arch: "",
      ram: "",
      os: "",
      cores: "",
      threads: "",
      stamp: 0,
      groups: {},
      nvram: null,
    });
    return (
      <Volumes
        machine={scan}
        t={(en) => en}
        advanced={false}
        busy={false}
        open={() => {}}
        select={() => {}}
        owned={owned}
        mount={() => requests++}
      />
    );
  };
  const view = render(renderDisk());
  fireEvent.click(view.getByText("Mount read-only"));
  expect(requests).toBe(0);
  fireEvent.click(view.getByText("Confirm"));
  expect(requests).toBe(1);
  view.rerender(renderDisk(true));
  expect(view.queryByText("Unmount")).toBeNull();
  view.rerender(renderDisk(true, [uuid]));
  expect(view.getByText("Unmount")).toBeTruthy();
});
