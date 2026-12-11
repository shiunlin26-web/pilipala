import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./ui";

describe("Button", () => {
  it("按鈕上顯示傳進去的字", () => {
    render(<Button>送出</Button>);

    expect(screen.getByRole("button", { name: "送出" })).toBeInTheDocument();
  });
});
