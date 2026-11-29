import {
  buildIncompleteStudentConfirmationMessage,
  formatImportantStudentFields,
  getMissingClassRosterFields,
  getMissingImportantStudentFields,
} from "../student-profile-completeness";

describe("student profile completeness", () => {
  it("accepts either athlete document in the roster without a personal phone", () => {
    const profile = { name: "Atleta de teste", birthDate: "2012-08-09" };
    expect(getMissingClassRosterFields({ ...profile, rg: "1234567" })).toEqual([]);
    expect(getMissingClassRosterFields({ ...profile, cpfMasked: "***.***.***-42" })).toEqual([]);
    expect(getMissingClassRosterFields({ ...profile, rg: " " })).toEqual(["phone", "cpf"]);
    expect(getMissingClassRosterFields({ rg: "1234567" })).toEqual(["name", "birthDate"]);
  });

  it("identifies the important fields that are still missing", () => {
    expect(getMissingImportantStudentFields({ name: "", birthDate: "", phone: "", cpfMasked: "" })).toEqual([
      "name",
      "phone",
      "birthDate",
      "cpf",
    ]);
    expect(
      getMissingImportantStudentFields({
        name: "Gustavo Ribeiro",
        birthDate: "2012-08-09",
        phone: "+55 (41) 99999-9999",
        cpfMasked: "***.***.***-42",
      })
    ).toEqual([]);
  });

  it("formats a clear confirmation before saving an incomplete profile", () => {
    const fields = getMissingImportantStudentFields({
      name: "Gustavo Ribeiro",
      birthDate: "",
      phone: "",
      cpfMasked: "",
    });

    expect(formatImportantStudentFields(fields)).toBe(
      "celular, data de nascimento e CPF"
    );
    expect(buildIncompleteStudentConfirmationMessage(fields)).toContain(
      "Cadastro incompleto"
    );
  });
});
