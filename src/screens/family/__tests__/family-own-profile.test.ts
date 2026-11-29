import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { FamilyProfileScreen } from "../FamilyProfileScreen";
import FamilyAthleteRoute from "../../../../app/family/athlete";

const mockUpdateProfileName = jest.fn();
const mockAthleteEditor = jest.fn();
const mockNavigate = jest.fn();
const mockSetActiveFamilyStudent = jest.fn();
const mockStudent = {
  relationshipId: "relationship-a",
  relationshipType: "guardian",
  relationshipLabel: "Responsável",
  studentId: "student-a",
  studentName: "Atleta de teste",
  organizationId: "organization-a",
  organizationName: "Instituição de teste",
  canViewProfile: true,
};
const mockOtherStudent = { ...mockStudent, relationshipId: "relationship-b", studentId: "student-b", studentName: "Outro atleta" };
const mockRestrictedStudent = { ...mockStudent, relationshipId: "relationship-c", studentId: "student-c", studentName: "Atleta sem acesso", canViewProfile: false };
let mockSelectedStudent = mockStudent;

jest.mock("expo-router", () => ({ useIsFocused: () => true, useRouter: () => ({ navigate: mockNavigate, push: jest.fn() }) }));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: jest.requireActual("react-native").View }));
jest.mock("react-native-svg", () => ({ __esModule: true, default: "Svg", Circle: "Circle", Path: "Path", Rect: "Rect" }));
jest.mock("../../../auth/auth", () => ({
  useAuth: () => ({
    session: { user: { id: "guardian", email: "guardian@example.test", user_metadata: { full_name: "guardian", name: "Ana Responsável" } } },
    signOut: jest.fn(),
    updateProfileName: mockUpdateProfileName,
  }),
}));
jest.mock("../../../auth/role", () => ({
  useRole: () => ({
    role: "family",
    availableRoles: ["family"],
    familyContexts: [mockStudent, mockOtherStudent, mockRestrictedStudent],
    selectedFamilyStudent: mockSelectedStudent,
    setActiveFamilyStudent: mockSetActiveFamilyStudent,
  }),
}));
jest.mock("../../../observability/perf", () => ({ markRender: jest.fn() }));
jest.mock("../../../ui/app-theme", () => ({ useAppTheme: () => ({ colors: {} }) }));
jest.mock("../../../ui/confirm-dialog", () => ({ useConfirmDialog: () => ({ confirm: jest.fn() }) }));
jest.mock("../../../ui/icon-registry", () => ({ GoAtletaIcon: () => null }));
jest.mock("../../../ui/use-responsive-layout", () => ({ useResponsiveLayout: () => ({ density: { cardPadding: 12 } }) }));
jest.mock("../../../ui/ModalSheet", () => ({
  ModalSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null,
}));
jest.mock("../GuardianAthleteInvite", () => ({ GuardianAthleteInvite: () => null }));
jest.mock("../FamilyAthleteEditor", () => ({ FamilyAthleteEditor: (props: unknown) => { mockAthleteEditor(props); return null; } }));
jest.mock("../../../components/ui/ResponsivePage", () => ({ ResponsivePage: ({ children }: { children: React.ReactNode }) => children }));

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
  mockSelectedStudent = mockStudent;
  mockAthleteEditor.mockClear();
  mockNavigate.mockClear();
  mockSetActiveFamilyStudent.mockReset();
});

afterEach(() => jest.restoreAllMocks());

test("shows the signed-in guardian as the profile identity and keeps the athlete under links", () => {
  const screen = render(React.createElement(FamilyProfileScreen));
  expect(screen.getByLabelText("Avatar de Ana Responsável")).toBeTruthy();
  expect(screen.queryByLabelText("Avatar de Atleta de teste")).toBeNull();
  expect(screen.getByText("guardian@example.test")).toBeTruthy();
  fireEvent.press(screen.getByRole("tab", { name: "Vínculos" }));
  expect(screen.getByRole("button", { name: /Atleta de teste.*vínculo em uso/ })).toBeTruthy();
});

test("saves only the normalized name of the signed-in account", async () => {
  mockUpdateProfileName.mockResolvedValue(undefined);
  const screen = render(React.createElement(FamilyProfileScreen));
  fireEvent.press(screen.getByRole("button", { name: "Editar perfil" }));
  const nameInput = screen.getByLabelText("Nome completo");
  expect(nameInput.props.value).toBe("Ana Responsável");
  fireEvent.changeText(nameInput, "  Ana   da Silva ");
  await act(async () => {
    fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
  });
  await waitFor(() => expect(screen.queryByLabelText("Nome completo")).toBeNull());
  expect(mockUpdateProfileName.mock.calls).toEqual([["Ana da Silva"]]);
});

test("opens the dedicated athlete profile from Vínculos", () => {
  const screen = render(React.createElement(FamilyProfileScreen));
  fireEvent.press(screen.getByRole("tab", { name: "Vínculos" }));
  fireEvent.press(screen.getByRole("button", { name: /Abrir perfil de Atleta de teste.*vínculo em uso/ }));
  expect(screen.queryByRole("button", { name: "Ver perfil" })).toBeNull();
  expect(mockSetActiveFamilyStudent).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith("/family/athlete");
});

test("opens the profile after selecting the athlete clicked in Vínculos", async () => {
  mockSetActiveFamilyStudent.mockResolvedValue(true);
  const screen = render(React.createElement(FamilyProfileScreen));
  fireEvent.press(screen.getByRole("tab", { name: "Vínculos" }));
  fireEvent.press(screen.getByRole("button", { name: /Abrir perfil de Outro atleta/ }));
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(mockSetActiveFamilyStudent).toHaveBeenCalledWith("student-b");
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/family/athlete"));
});

test("allows switching to a restricted relationship without opening a profile", async () => {
  mockSetActiveFamilyStudent.mockResolvedValue(true);
  const screen = render(React.createElement(FamilyProfileScreen));
  fireEvent.press(screen.getByRole("tab", { name: "Vínculos" }));
  const row = screen.getByRole("button", { name: /Acompanhar Atleta sem acesso/ });
  fireEvent.press(row);
  expect(mockSetActiveFamilyStudent).toHaveBeenCalledWith("student-c");
  await waitFor(() => expect(row).toBeEnabled());
  expect(mockNavigate).not.toHaveBeenCalled();
});

test("loads the athlete page only for a guardian with profile access", () => {
  mockSelectedStudent = { ...mockStudent, canViewProfile: false };
  const screen = render(React.createElement(FamilyAthleteRoute));
  expect(screen.getByText("Perfil indisponível")).toBeTruthy();
  expect(mockAthleteEditor).not.toHaveBeenCalled();

  mockSelectedStudent = mockStudent;
  screen.rerender(React.createElement(FamilyAthleteRoute));
  expect(mockAthleteEditor).toHaveBeenCalledWith(expect.objectContaining({ relationship: mockStudent }));
});
