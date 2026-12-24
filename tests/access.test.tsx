// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CloudAccess } from "../src/components/CloudAccess";

afterEach(cleanup);

describe("password-free access", () => {
  it("requests an email, supports the keypad and backspace, and submits exactly six digits", async () => {
    const request = vi.fn(async () => {});
    const verify = vi.fn(async () => {});
    render(<CloudAccess onRequestCode={request} onAuthenticate={verify} onThemeChange={vi.fn()}
      onModeChange={vi.fn()} error="" theme="light" busy={false} />);
    expect(screen.getByText("PERSONAL DASHBOARD").querySelector("svg")).toBeNull();
    expect(screen.queryByLabelText("Password")).toBeNull();
    const email = "test@example.org";
    const click = (name: string) => fireEvent.click(screen.getByRole("button", {name}));
    fireEvent.change(screen.getByLabelText("Email"), {target: {value: email}});
    click("Send code");
    const input = await screen.findByLabelText("One-time code");
    expect(request).toHaveBeenCalledWith(email);
    expect(screen.getByText(/Resend in/)).toBeDisabled();
    click("0");
    click("8");
    click("Delete digit");
    expect(input).toHaveValue("0");
    for (const digit of "1234") click(digit);
    expect(verify).not.toHaveBeenCalled();
    click("5");
    expect(verify).toHaveBeenCalledWith({mode:"verify", email, code:"012345"});
    await waitFor(() => expect(input).toHaveValue(""));
    fireEvent.paste(input, {clipboardData:{getData: () => "321 098"}});
    expect(verify).toHaveBeenLastCalledWith({mode:"verify", email, code:"321098"});
    await waitFor(() => expect(input).toHaveValue(""));
    click("Change email");
    expect(screen.getByLabelText("Email")).toHaveValue(email);
  });
});
