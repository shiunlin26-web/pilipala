import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomePage } from "./HomePage";

describe("h1", () => {
  it("頁面上顯示pilipala", () => {
    render(
      <>
        <HomePage />
      </>,
    );

    expect(screen.getByRole("heading", { name: "pilipala" })).toBeInTheDocument();
  });
});
