import { parseCsvRows, parseStudentImportMatrix } from "../application/student-import-file";

describe("student import file", () => {
  it("recognizes the Rede CSV, including its header, quoted fields and distinct document owners", () => {
    const csv = '\uFEFFNome do Atleta,Data de Nascimento,RG,Nome do Responsável,CPF do Responsável,Email do Responsável,Plano escolhido\r\n' +
      '"Aluna, Exemplo",04/02/2012,012345678,Responsável Exemplo,00123456789,familia@example.invalid,Tarde';
    expect(parseStudentImportMatrix(parseCsvRows(csv))).toEqual({
      mode: "documents",
      planRows: [{ row: 1, name: "Aluna, Exemplo", birthDate: "2012-02-04", plan: "Tarde" }],
      rows: [{ sourceRowNumber: 1, name: "Aluna, Exemplo", birthDate: "2012-02-04", rg: "012345678",
        guardianName: "Responsável Exemplo", guardianCpf: "00123456789" }],
    });
  });

  it("recognizes the checked mixed-document template even with empty athlete documents", () => {
    const parsed = parseStudentImportMatrix([
      ["Nome do Atleta", "Data de Nascimento", "CPF/RG do atleta", "Nome do Responsável", "CPF do Responsável"],
      ["Joana", "01/03/2011", "", "Rita", "01234567890"],
      ["", "", "00321123", "", ""],
      ["Maria", "01/04/2012", "00123456", "", ""],
    ]);
    expect(parsed.mode).toBe("documents");
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[0].athleteDocument).toBeUndefined();
    expect(parsed.rows[2]).toMatchObject({ sourceRowNumber: 3, athleteDocument: "00123456" });
  });

  it("keeps separate explicit athlete CPF and RG columns and rejects duplicate owner columns", () => {
    expect(parseStudentImportMatrix([["Nome", "RG", "CPF atleta", "CPF responsável"],
      ["X", "000123456", "01234567891", "00123456789"]])).toMatchObject({
        mode: "documents", rows: [{ athleteCpf: "01234567891", rg: "000123456", guardianCpf: "00123456789" }],
      });
    expect(() => parseStudentImportMatrix([["Nome", "CPF da mãe", "CPF do pai"]])).toThrow(/mesmo campo/);
  });

  it("keeps conventional student imports available and routes uncertain RG to documents only", () => {
    expect(parseStudentImportMatrix([["Nome", "Turma"], ["Júlia", "Sub-12"]]).mode).toBe("standard");
    expect(parseStudentImportMatrix([["Nome", "RG", "Turma"], ["Júlia", "92345678", "Sub-12"]]).mode).toBe("choice");
    expect(parseStudentImportMatrix([["Nome", "RG", "Turma"], ["Júlia", "00000000000", "Sub-12"]]).mode).toBe("documents");
    expect(parseStudentImportMatrix([["Júlia", "12345", "11/02/2011", "", "Sub-12"]])).toMatchObject({
      mode: "standard", rows: [{ name: "Júlia", ra: "12345", className: "Sub-12" }],
    });
  });
});
