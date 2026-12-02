import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { GuardianWorkbench } from "@/features/guardian/guardian-workbench";
import { useVayShieldStore } from "@/stores/useVayShieldStore";

beforeEach(() => {
  useVayShieldStore.getState().resetAllLocalData();
  useVayShieldStore.getState().setGuardianSession(null);
});

describe("Cổng người thân /guardian (GuardianWorkbench)", () => {
  it("tự điền mã 6 ký tự sạch từ URL, bỏ ký tự dễ nhầm 0 và I", () => {
    render(<GuardianWorkbench initialCode="k7m0i9p2" />);

    const codeInput = screen.getByLabelText(/Mã ghép đôi 6 ký tự/i) as HTMLInputElement;
    expect(codeInput.value).toBe("K7M9P2");
    expect(screen.getByRole("button", { name: /Kết nối bảo hộ/i })).toBeEnabled();
  });
});
