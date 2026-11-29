import { responsiveBreakpoints } from "../../ui/responsive-layout";
import type { ClassGroup, Student } from "../../core/models";
import { PersonProfilePage } from "../profiles/PersonProfilePage";
import { StudentSportsParticipations } from "./components/StudentSportsParticipations";
import { StudentClassHistoryTab } from "./StudentClassHistoryTab";
import { StudentFinanceTab } from "./StudentFinanceTab";
import { studentProfileAge } from "./application/student-profile";
import { StudentMembershipBadge } from "./components/StudentMembershipBadge";

type Props = {
  student: Student;
  classGroup: ClassGroup | null;
  visibleClasses: ClassGroup[];
  organizationName: string;
  organizationId: string;
  canViewFinance: boolean;
  showParticipations?: boolean;
  photoUri: string | null;
  onBack: () => void;
  onEdit: () => void;
  onEditPhoto: () => void;
  onMessage: () => void;
  onManageClass: () => void;
  onOpenFinance?: () => void;
};

export function StudentProfilePage({ student, classGroup, visibleClasses, organizationName, organizationId, canViewFinance, showParticipations, photoUri, onBack, onEdit, onEditPhoto, onMessage, onManageClass, onOpenFinance }: Props) {
  const age = studentProfileAge(student);
  const fields = [
    { label: "Instituição", value: organizationName },
    { label: "Unidade", value: classGroup?.unit },
    { label: "Idade", icon: "personSolid" as const, value: age === null ? undefined : `${age} anos` },
    { label: "Turma", icon: "classes" as const, value: classGroup?.name },
    {
      label: "Atleta desde",
      icon: "calendar" as const,
      value: student.createdAt && Number.isFinite(Date.parse(student.createdAt))
        ? new Date(student.createdAt).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
        : null,
    },
    { label: "Responsável", value: student.guardianName || "Não informado" },
    { label: "Parentesco", value: student.guardianRelation },
    { label: "Contato do responsável", value: student.guardianPhone },
    { label: "Contato do atleta", value: student.phone },
  ];
  return <PersonProfilePage
    testID="student-profile"
    name={student.name}
    role="Atleta"
    roleBadge={<StudentMembershipBadge status={student.membershipStatus} />}
    identityBesideAvatar
    overviewSidebarBreakpoint={responsiveBreakpoints.splitView}
    context="Atletas"
    organizationName={organizationName}
    locationLabel={classGroup?.unit}
    photoUri={photoUri}
    classes={classGroup ? [classGroup] : []}
    classesContent={showParticipations ? false : <StudentClassHistoryTab student={student} organizationId={organizationId} classes={visibleClasses} currentOnly onManage={onManageClass} />}
    overviewContent={showParticipations ? <StudentSportsParticipations organizationId={organizationId} studentId={student.id}
      classes={visibleClasses} classId={student.classId} membershipStatus={student.membershipStatus} onManageClasses={onManageClass} /> : undefined}
    classesTabContent={<StudentClassHistoryTab student={student} organizationId={organizationId} classes={visibleClasses} onManage={onManageClass} />}
    onBack={onBack}
    onEditProfile={onEdit}
    onEditPhoto={onEditPhoto}
    onMessage={onMessage}
    aboutItems={fields}
    financeContent={canViewFinance ? <StudentFinanceTab organizationId={organizationId} studentId={student.id} onOpenFinance={onOpenFinance} /> : undefined}
    summary={false}
    onManageClasses={onManageClass}
  />;
}
