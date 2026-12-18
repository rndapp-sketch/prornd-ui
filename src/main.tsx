// =-=-=-=-=-=

import { FRAPPE_BASE_URL } from "@/utils/frappeUrl";
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { FrappeProvider } from 'frappe-react-sdk';
import { decodeCredit } from '@/lib/credit';
import { getGitLeaderboard } from '@/lib/leaderboard';

import { ErrorBoundary, RouteErrorFallback } from '@/components/ErrorBoundary';

import './index.css';

// Import Components and Pages
import App from './App.tsx';
import Login from './pages/Login.tsx';
import LandingPage from './pages/landing.tsx';
import Home from './pages/Home.tsx';
import PiHomePage from './pages/PiHomePage.tsx';
import PiFinancialDashboard from './pages/PiFinancialDashboard.tsx';
import Dashboard from './pages/Dashboard.tsx';
import AuthRouteWrapper from './components/AuthRouteWrapper.tsx';
import ProjectRegistration from './pages/ProjectRegistration.tsx';
import ProjectProposal from './pages/ProjectProposal.tsx';
import Endorsement from './pages/Endorsement.tsx';
import AddFundSanction from './pages/AddFundSanction.tsx';
// import AddReceivedFunds from './pages/AddReceivedFunds.tsx';
// import { UserCreation } from './pages/UserCreation.tsx'; // This one was correct as named
// import UserList from './pages/UserList.tsx';
import ProjectsView from './pages/ProjectsView.tsx';
import RndStaffModules from './pages/RndStaffModules.tsx';
import { OtherPIView } from './pages/OtherPIView.tsx';
import ProjectDetails from './pages/ProjectDetails.tsx'; // Import ProjectDetails
import ProjectDetailsOverview from './pages/ProjectDetailsOverview.tsx';
import ProjectLedgerFull from './pages/ProjectLedgerFull.tsx';
import HRPortal from './pages/HRPortal.tsx';
import AddFundReceived from './pages/AddFundReceived.tsx';
import { HosRndDashboard } from './pages/dashboards/HosRndDashboard.tsx';
import { DorndDashboard } from './pages/dashboards/DorndDashboard.tsx';
import { HeadDashboard } from './pages/dashboards/HeadDashboard.tsx';
import { RndStaffDashboard } from './pages/dashboards/RndStaffDashboard.tsx';
import { ProjectStaffDashboard } from './pages/dashboards/ProjectStaffDashboard.tsx';
import { DirectorDashboard } from './pages/dashboards/DirectorDashboard.tsx';
import { AdoRndDashboard } from './pages/dashboards/AdoRndDashboard.tsx';
import GenerateReport from './pages/dashboards/GenerateReport.tsx';
import InstituteReportingModule from './pages/dashboards/InstituteReportingModule.tsx';
import { StudentDashboard } from './pages/dashboards/StudentDashboard.tsx';
import { IndependentResearcherDashboard } from './pages/dashboards/IndependentResearcherDashboard.tsx';
import Reimbursement from './pages/reimbursement/Reimbursement.tsx';
import ApplicationTypeList from './pages/ApplicationTypeList.tsx';
import PendingTask from './pages/PendingTask.tsx';
import PendingApplication from './pages/PendingApplication.tsx';
import PendingTaskDetails from './pages/PendingTaskDetails.tsx';
import DynamicFormPage from './pages/DynamicFormPage.tsx'; // Import DynamicFormPage
import FundReceivedDetails from './pages/FundReceivedDetails.tsx';
import ProjectProposalDetails from './pages/ProjectProposalDetails.tsx';
import EndorsementCertificateView from './pages/EndorsementCertificateView.tsx';
import ProjectAnalytics from './pages/ProjectAnalytics.tsx';
import DepositSlipForm from './pages/DepositSlipForm.tsx';
import DepositSlipDetails from './pages/DepositSlipDetails.tsx';
import TemporaryAdvance from './pages/TemporaryAdvance.tsx';
import ReimbursementDetails from './pages/application/ReimbursementDetails.tsx';
import TravelForm from './pages/application/TravelForm.tsx';
import TravelDetails from './pages/application/TravelDetails.tsx';
import TADASettlementForm from './pages/application/TADASettlementForm.tsx';
import ProjectStaffResignationForm from './pages/application/ProjectStaffResignationForm.tsx';
import ProjectStaffExtensionForm from './pages/application/ProjectStaffExtensionForm.tsx';
import ExtensionOrderEditor from './pages/application/ExtensionOrderEditor.tsx';
import IDCardRequestForm from './pages/application/IDCardRequestForm.tsx';
import MySalarySlip from './pages/application/MySalarySlip';
import HRIDCardManagement from './pages/application/HRIDCardManagement.tsx';
import ProInvForm from './pages/application/ProInvForm.tsx';
import TaskRegistry from './pages/TaskRegistry.tsx';
import PutBackDocuments from './pages/PutBackDocuments.tsx';
import RecruitmentAdvertisement from './pages/RecruitmentAdvertisement.tsx';
import TaskRegistryDetails from './pages/TaskRegistryDetails.tsx';
import TemporaryAdvanceDetails from './pages/application/TemporaryAdvanceDetails.tsx';
import Payments from './pages/Payments.tsx';
import TrackApplication from './pages/TrackApplication.tsx';
import AddedStudents from './pages/AddedStudents.tsx';
import AdvanceSettlementForm from './pages/application/AdvanceSettlementForm.tsx';
import AdvanceSettlementDetails from './pages/application/AdvanceSettlementDetails.tsx';
import DisbursalOfHonorarium from './pages/application/DisbursalOfHonorarium.tsx';
import DisbursalOfHonorariumForm from './pages/application/DisbursalOfHonorariumForm.tsx';
import DisbursalOfHonorariumDetails from './pages/application/DisbursalOfHonorariumDetails.tsx';
import TopUpFellowshipForm from './pages/application/TopUpFellowshipForm.tsx';
import TopUpFellowshipDetails from './pages/application/TopUpFellowshipDetails.tsx';
import DisbursalOfConsultancy from './pages/application/DisbursalOfConsultancy.tsx';
import DisbursalOfConsultancyForm from './pages/application/DisbursalOfConsultancyForm.tsx';
import DisbursalOfConsultancyDetails from './pages/application/DisbursalOfConsultancyDetails.tsx';
import LoanRequestForm from './pages/application/LoanRequestForm.tsx';
import LoanRequestDetails from './pages/application/LoanRequestDetails.tsx';
import LoanSettlementDetails from './pages/application/LoanSettlementDetails.tsx';
import UCRequestForm from './pages/application/UCRequestForm.tsx';
import UCRequestDetails from './pages/application/UCRequestDetails.tsx';
import UCFormatLibrary from './pages/application/UCFormatLibrary.tsx';
import { UC_REQUEST_ENABLED } from './config/features';
import MiscellaneousCommit from './pages/application/MiscellaneousCommit.tsx';
import MiscellaneousCommitForm from './pages/application/MiscellaneousCommitForm.tsx';
import MiscellaneousCommitDetails from './pages/application/MiscellaneousCommitDetails.tsx';
import VendorPaymentList from './pages/application/VendorPaymentList.tsx';
import VendorPaymentForm from './pages/application/VendorPaymentForm.tsx';
import VendorPaymentDetails from './pages/application/VendorPaymentDetails.tsx';
import AccHeadToHeadTransferForm from './pages/application/AccHeadToHeadTransferForm.tsx';
import AccHeadToHeadTransferDetails from './pages/application/AccHeadToHeadTransferDetails.tsx';
import DirectPurchase from './pages/DirectPurchase.tsx';
import DirectPurchaseDetails from './pages/application/DirectPurchaseDetails.tsx';
import P11Form from './pages/application/P11Form.tsx';
import SanctionSheetForm from './pages/application/SanctionSheetForm.tsx';
import RecruitmentAdhocContractualForm from './pages/application/RecruitmentAdhocContractualForm.tsx';
import CandidateApplications from './pages/application/CandidateApplications.tsx';
import CandidateDetails from './pages/application/CandidateDetails.tsx';
import IndentCumSanctionSheetForm from './pages/application/IndentCumSanctionSheetForm.tsx';
import IndentGeneralForm from './pages/application/IndentGeneralForm.tsx';
import IndentGeneralFormDetails from './pages/application/IndentGeneralFormDetails.tsx';
import RateContractForm from './pages/application/RateContractForm.tsx';
import UniversalRegistrationForm from './pages/application/UniversalRegistrationForm.tsx';
import UniversalUserForm from './pages/application/UniversalUserForm.tsx';
import SelectionCommitteeReportForm from './pages/application/SelectionCommitteeReportForm.tsx';
import AppointmentOrderPage from './pages/application/AppointmentOrderPage.tsx';
import MedicalReportPage from './pages/application/MedicalReportPage.tsx';
import JoiningReportPage from './pages/application/JoiningReportPage.tsx';
import ProjectStaffJoiningForm from './pages/application/ProjectStaffJoiningForm.tsx';
import DepartmentProjects from './pages/DepartmentProjects.tsx';
import AdminLogin from './pages/AdminLogin.tsx';
import NIQForm from './pages/application/NIQForm.tsx';
import Profile from './pages/Profile.tsx';
import StudentProfile from './pages/StudentProfile.tsx';
import WhatsNew from './pages/WhatsNew.tsx';
import { HeadOverview } from './pages/dashboards/HeadOverview.tsx';
import MessagesPage from './pages/messages/MessagesPage.tsx';
import DirectorPdfUpload from './pages/application/DirectorPdfUpload.tsx';
import TopUpFellowshipFacultyAdmission from './pages/application/TopUpFellowshipFacultyAdmission.tsx';
import SalaryModule from './pages/application/SalaryModule';
import ResearchHighlights from './pages/ResearchHighlights';
import KafkaMessages from './pages/KafkaMessages';
import LegacyExcelUpload from './pages/LegacyExcelUpload';
import ProjectStaffAttendance from './pages/ProjectStaffAttendance';
import ProjectStaffDetailsList from './pages/ProjectStaffDetailsList';
import ProjectStaffCreate from './pages/ProjectStaffCreate';
import ProjectStaffDetailView from './pages/ProjectStaffDetailView';
import SalaryRegisterFull from './pages/application/SalaryRegisterFull';
import DelegateUser from './pages/DelegateUser.tsx';
import DelegatedToMe from './pages/DelegatedToMe.tsx';
import { bootstrapActingProfile } from '@/lib/actingProfile';
import CoProjectView from './pages/CoProjectView.tsx';
import LeaveModule from './pages/LeaveModule.tsx';
import LeaveModuleForm from './pages/LeaveModuleForm.tsx';
import LeaveModuleDetails from './pages/LeaveModuleDetails.tsx';
import FormApplication from './pages/FormApplication.tsx';
import MyLegacyProjects from './pages/MyLegacyProjects.tsx';
import { ProjectSearch } from './pages/ProjectSearch.tsx';
import ConsultancyInvoice from './pages/ConsultancyInvoice.tsx';
import ConsultancyInvoiceDetails from './pages/ConsultancyInvoiceDetails.tsx';
import KafkaTrace from './pages/KafkaTrace.tsx';
import { ProjectLedgerExport } from './pages/ProjectLedgerExport.tsx';
import NotFound from './pages/NotFound.tsx';

const router = createBrowserRouter(
    [
        {
            path: "/",
            element: <App />, // Your main layout component (with navbar, etc.)
            errorElement: <RouteErrorFallback />,
            children: [
                {
                    path: "temporary-advance/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TemporaryAdvanceDetails />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "",
                    element: <LandingPage />, // Public landing page
                },
                {
                    path: "student-profile",
                    element: <StudentProfile />,
                },
                {
                    path: "login",
                    element: <Login />,
                },
                {
                    path: "x-admin",
                    element: <AdminLogin />,
                },
                {
                    // This is the main entry point after login, which handles redirection
                    // AuthRouteWrapper is removed here as Dashboard itself handles role-based redirection
                    path: "dashboard",
                    element: <Dashboard />,
                },
                {
                    // Protected route for non-permanent employees
                    path: "home",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <Home />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    // PI's account-wise financial dashboard and ledger records across all their projects
                    path: "pi-financial-dashboard",
                    element: (
                        <AuthRouteWrapper allowedRole="Permanent Employee">
                            <PiFinancialDashboard />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    // Protected route for Permanent Employees
                    path: "pihomepage",
                    element: (
                        <AuthRouteWrapper allowedRole="Permanent Employee">
                            <PiHomePage />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-analytics",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectAnalytics />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-registration",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectRegistration />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-registration/new/:tempId",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectRegistration />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-registration/:docname",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectRegistration />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-proposal",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User"> {/* Adjust role as needed */}
                            <ProjectProposal />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "endorsement",
                    element: (
                        <AuthRouteWrapper allowedRole="Permanent Employee"> {/* Adjust role as needed */}
                            <Endorsement />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-proposal-details/:name",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectProposalDetails />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "endorsement-certificate/:name",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <EndorsementCertificateView />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "add-fund-sanction",
                    element: (
                        <AuthRouteWrapper allowedRole="Permanent Employee"> {/* Adjust role as needed */}
                            <AddFundSanction />
                        </AuthRouteWrapper>
                    ),
                },
                // {
                //   path: "project-details-overview:projectName/add-fund-sanctiond",
                //   element: (
                //     <AuthRouteWrapper allowedRole="Permanent Employee"> {/* Adjust role as needed */}
                //       <AddFundReceived />
                //     </AuthRouteWrapper>
                //   ),
                // },
                {
                    path: "add-fund-received/:projectName/",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <AddFundReceived />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "hos-rnd",
                    element: (
                        <AuthRouteWrapper allowedRole="Hos, RnD (Head of Section, RnD)"> {/* Adjust role as needed */}
                            <HosRndDashboard />
                        </AuthRouteWrapper>
                    ),
                },
                // {
                //   path: "user-list",
                //   element: (
                //     <AuthRouteWrapper allowedRole="non-permanent"> {/* Adjust role as needed */}
                //       <UserList />
                //     </AuthRouteWrapper>
                //   ),
                // },
                {
                    path: "projects-view",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User"> {/* Adjust role as needed */}
                            <ProjectsView />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "rnd-staff-modules",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <RndStaffModules />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "co-projects",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <CoProjectView />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "other-pi",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <OtherPIView />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    // This is the parent route for the APPROVED project view
                    path: "project-details-overview/:projectName",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User" blockProjectStaff>
                            <ProjectDetailsOverview />
                        </AuthRouteWrapper>
                    ),
                },

                // --- THIS IS THE KEY CHANGE ---
                {
                    // This is now a nested route. The URL will be /project-details-overview/:projectName/add-fund-sanction
                    path: "project-details-overview/:projectName/add-fund-sanction",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User" blockProjectStaff>
                            <AddFundSanction />
                        </AuthRouteWrapper>
                    ),
                },
                // --- END OF CHANGE ---

                {
                    path: "project-details-overview/:projectName/proforma-invoice",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User" blockProjectStaff>
                            <ProInvForm />
                        </AuthRouteWrapper>
                    ),
                },

                {
                    // HoS review route — opened from the dashboard pending-task list,
                    // keyed by the Proforma Invoice's own name.
                    path: "proforma-invoice/:docname",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProInvForm />
                        </AuthRouteWrapper>
                    ),
                },

                {
                    path: "project-ledger-full/:projectName",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User" blockProjectStaff>
                            <ProjectLedgerFull />
                        </AuthRouteWrapper>
                    ),
                },

                // Your other project details route for non-approved projects
                {
                    path: "project-details/:projectName",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User" blockProjectStaff>
                            <ProjectDetails />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "director-dashboard",
                    element: (
                        <AuthRouteWrapper allowedRole={["Director", "Dean, RnD", "Ado_RnD", "Hos, RnD (Head of Section, RnD)"]}>
                            <DirectorDashboard />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "generate-report",
                    element: (
                        <AuthRouteWrapper allowedRole={["Director", "Dean, RnD", "Ado_RnD", "Hos, RnD (Head of Section, RnD)"]}>
                            <GenerateReport />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "institute-reporting-module",
                    element: (
                        <AuthRouteWrapper allowedRole={["Director", "Dean, RnD", "Ado_RnD", "Hos, RnD (Head of Section, RnD)"]}>
                            <InstituteReportingModule />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "dean-dashboard",
                    element: (<AuthRouteWrapper allowedRole="Dean, RnD"><DorndDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "head-overview",
                    element: (
                        <AuthRouteWrapper allowedRole="head_approver_1">
                            <HeadOverview />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "head-dashboard",
                    element: (<AuthRouteWrapper allowedRole="head_approver_1"><HeadDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "hos-rnd-dashboard", // Renamed for clarity
                    element: (<AuthRouteWrapper allowedRole="Hos, RnD (Head of Section, RnD)"><HosRndDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "rnd-staff-dashboard",
                    element: (<AuthRouteWrapper allowedRole="staff, RnD"><RndStaffDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "project-search",
                    element: (<AuthRouteWrapper allowedRole="staff, RnD"><ProjectSearch /></AuthRouteWrapper>),
                },
                {
                    path: "consultancy-invoice",
                    element: (<AuthRouteWrapper allowedRole="MISC_IISI"><ConsultancyInvoice /></AuthRouteWrapper>),
                },
                {
                    path: "consultancy-invoice/:projectNo/:fundRef",
                    element: (<AuthRouteWrapper allowedRole="MISC_IISI"><ConsultancyInvoiceDetails /></AuthRouteWrapper>),
                },
                {
                    path: "kafka-trace",
                    element: (<AuthRouteWrapper allowedRole="System Manager"><KafkaTrace /></AuthRouteWrapper>),
                },
                {
                    path: "project-ledger-export",
                    element: (<AuthRouteWrapper allowedRole="staff, RnD"><ProjectLedgerExport /></AuthRouteWrapper>),
                },
                {
                    path: "project-staff-dashboard",
                    element: (<AuthRouteWrapper allowedRole="project staff"><ProjectStaffDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "student-dashboard",
                    element: (<AuthRouteWrapper allowedRole="Student"><StudentDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "independent-researcher-dashboard",
                    element: (<AuthRouteWrapper allowedRole="Independent Researcher"><IndependentResearcherDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "ado-rnd-dashboard",
                    element: (<AuthRouteWrapper allowedRole="Ado_RnD"><AdoRndDashboard /></AuthRouteWrapper>),
                },
                {
                    path: "department-projects",
                    element: (
                        <AuthRouteWrapper allowedRole="head_approver_1">
                            <DepartmentProjects />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "hr-portal",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User"> {/* Adjust role as needed */}
                            <HRPortal />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "application-list",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ApplicationTypeList />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "reimbursement",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <Reimbursement />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "reimbursement/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ReimbursementDetails />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "dynamic-form/:doctype_name",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User"> {/* Adjust role as needed */}
                            <DynamicFormPage /> {/* doctype_name will be passed via URL param */}
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "pending-task",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'Director',
                            'Dean, RnD',
                            'Ado_RnD',
                            'head_approver_1',
                            'Hos, RnD (Head of Section, RnD)',
                            'staff, RnD',
                            'Permanent Employee'
                        ]}>
                            <PendingTask />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "recruitment-advertisement",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <RecruitmentAdvertisement />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "pending-application",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'Director',
                            'Dean, RnD',
                            'Ado_RnD',
                            'head_approver_1',
                            'Hos, RnD (Head of Section, RnD)',
                            'staff, RnD',
                            'Permanent Employee'
                        ]}>
                            <PendingApplication />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    // Project Registration applications surfaced in the PI Inbox (Pending
                    // Application) open here instead of the editable draft form or the
                    // generic Pending Task details route — same ProjectDetailsView review
                    // UI, but scoped under pending-application so "Back" returns there.
                    path: "pending-application/project-registration/:projectName",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'Director',
                            'Dean, RnD',
                            'Ado_RnD',
                            'head_approver_1',
                            'Hos, RnD (Head of Section, RnD)',
                            'staff, RnD',
                            'Permanent Employee'
                        ]}>
                            <ProjectDetails backUrl="/pending-application" backLabel="Back to Pending Applications" />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "pending-tasks/:doctype/:name",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'Director',
                            'Dean, RnD',
                            'Ado_RnD',
                            'head_approver_1',
                            'Hos, RnD (Head of Section, RnD)',
                            'staff, RnD',
                            'Permanent Employee'
                        ]}>
                            <PendingTaskDetails />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "fund-received/:name",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <FundReceivedDetails />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "deposit-slip-new/:fundReceivedName?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DepositSlipForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "deposit-slip/:name",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DepositSlipDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "temporary-advance",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TemporaryAdvance />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "travel",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TravelForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "travel/:docName",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TravelDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "ta-da-settlement",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TADASettlementForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "project-staff-resignation",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectStaffResignationForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "project-staff-extension",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectStaffExtensionForm />
                        </AuthRouteWrapper>
                    )
                },
                // Project staff — download own salary slip
                {
                    path: "my-salary-slip",
                    element: (
                        <AuthRouteWrapper allowedRole="project staff">
                            <MySalarySlip />
                        </AuthRouteWrapper>
                    )
                },
                // Extension / Re-engagement office order — R&D Staff, from the Task Registry
                {
                    path: "project-staff-extension/order/:docname",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <ExtensionOrderEditor />
                        </AuthRouteWrapper>
                    )
                },
                // Project staff — Employee ID Card request
                {
                    path: "id-card-request",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <IDCardRequestForm />
                        </AuthRouteWrapper>
                    )
                },
                // HR — verify requests and generate the printable ID card
                {
                    path: "hr-id-card-management",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <HRIDCardManagement />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-honorarium",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfHonorarium />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-honorarium-form/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfHonorariumForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "top-up-fellowship",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TopUpFellowshipForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "top-up-fellowship/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <TopUpFellowshipDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-honorarium/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfHonorariumDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-consultancy",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfConsultancy />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-consultancy-form/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfConsultancyForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-consultancy/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfConsultancyDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "loan-request",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <LoanRequestForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "loan-request/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <LoanRequestDetails />
                        </AuthRouteWrapper>
                    )
                },
                ...(UC_REQUEST_ENABLED ? [
                {
                    path: "uc-request",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <UCRequestForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "uc-request/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <UCRequestDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "uc-format-library",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <UCFormatLibrary />
                        </AuthRouteWrapper>
                    )
                },
                ] : []),
                {
                    path: "loan-settlement/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <LoanSettlementDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "miscellaneous-commit",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <MiscellaneousCommit />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "miscellaneous-commit-form",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <MiscellaneousCommitForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "miscellaneous-commit/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <MiscellaneousCommitDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "vendor-payment",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <VendorPaymentList />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "vendor-payment-form",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <VendorPaymentForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "vendor-payment/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <VendorPaymentDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "head-to-head-transfer-form",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <AccHeadToHeadTransferForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "head-to-head-transfer/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <AccHeadToHeadTransferDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "disbursal-of-honorarium/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DisbursalOfHonorariumDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "put-back-documents",
                    element: (
                        <AuthRouteWrapper allowedRole={['staff, RnD', 'System Manager']}>
                            <PutBackDocuments />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "task-registry",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'staff, RnD',
                            'Hos, RnD (Head of Section, RnD)',
                            'Dean, RnD',
                            'Ado_RnD',
                            'Director',
                            'head_approver_1'
                        ]}>
                            <TaskRegistry />
                        </AuthRouteWrapper>
                    )
                },
                {
                    // Read-only project view from the Task Registry (no sanction / fund / application actions)
                    path: "task-registry/project-details-overview/:projectName",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'staff, RnD',
                            'Hos, RnD (Head of Section, RnD)',
                            'Dean, RnD',
                            'Ado_RnD',
                            'Director',
                            'head_approver_1'
                        ]}>
                            <ProjectDetailsOverview hideActions />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "task-registry/:doctype/:name",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'staff, RnD',
                            'Hos, RnD (Head of Section, RnD)',
                            'Dean, RnD',
                            'Ado_RnD',
                            'Director',
                            'head_approver_1'
                        ]}>
                            <TaskRegistryDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "payments",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'staff, RnD',
                            'Hos, RnD (Head of Section, RnD)',
                        ]}>
                            <Payments />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "whats-new",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <WhatsNew />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "added-students",
                    element: (
                        <AuthRouteWrapper allowedRole="Permanent Employee">
                            <AddedStudents />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "track-application",
                    element: (
                        <AuthRouteWrapper allowedRole={[
                            'staff, RnD',
                            'Permanent Employee',
                            'head_approver_1',
                            'Hos, RnD (Head of Section, RnD)',
                            'Dean, RnD',
                            'Ado_RnD',
                        ]}>
                            <TrackApplication />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "advance-settlement",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <AdvanceSettlementForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "advance-settlement/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <AdvanceSettlementDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "direct-purchase",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DirectPurchase />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "direct-purchase/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DirectPurchaseDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "p11-form/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <P11Form />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "sanction-sheet/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <SanctionSheetForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "recruitment-adhoc-contractual/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <RecruitmentAdhocContractualForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "selection-committee-report/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <SelectionCommitteeReportForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "appointment-order",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <AppointmentOrderPage />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "medical-report",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <MedicalReportPage />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "joining-report",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <JoiningReportPage />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "project-staff-joining",
                    element: (
                        <AuthRouteWrapper allowedRole={["staff, RnD", "Hos, RnD (Head of Section, RnD)", "Dean, RnD", "Ado_RnD", "Director"]}>
                            <ProjectStaffJoiningForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "candidate-applications",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <CandidateApplications />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "candidate-details/:candidateId",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <CandidateDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "indent-cum-sanction-sheet/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <IndentCumSanctionSheetForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "indent-general-form/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <IndentGeneralForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "indent-general-form-details/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <IndentGeneralFormDetails />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "rate-contract",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <RateContractForm />
                        </AuthRouteWrapper>
                    )
                },
                {
                    path: "universal-registration/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User" blockedRole="project staff">
                            <UniversalRegistrationForm />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "universal-user/:id?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <UniversalUserForm />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "new-funding-agency",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <UniversalRegistrationForm isFundingAgency={true} />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "profile",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <Profile />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "delegate-user",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DelegateUser />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "role-delegation",
                    element: <Navigate to="/delegate-user?tab=account" replace />,
                },
                {
                    path: "delegated-to-me",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <DelegatedToMe />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "leave-module",
                    element: (
                        <AuthRouteWrapper allowedRole={["project staff", "IF - Inspired Faculty", "Independent Researcher"]}>
                            <LeaveModule />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "leave-module/new",
                    element: (
                        <AuthRouteWrapper allowedRole={["project staff", "IF - Inspired Faculty", "Independent Researcher"]}>
                            <LeaveModuleForm />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "leave-module/:id",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <LeaveModuleDetails />
                        </AuthRouteWrapper>
                    ),
                },

                {
                    path: "niq-form/:igfId?",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <NIQForm />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "director-pdf-upload",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <DirectorPdfUpload />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "top-up-fellowship-faculty-admission",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <TopUpFellowshipFacultyAdmission />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-staff-details",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <ProjectStaffDetailsList />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-staff-details/new",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <ProjectStaffCreate />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-staff-details/:name",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <ProjectStaffDetailView />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "project-staff-attendance",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <ProjectStaffAttendance />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "tools/research-highlights",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <ResearchHighlights />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "tools/kafka-messages",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <KafkaMessages />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "tools/legacy-excel-upload",
                    element: (
                        <AuthRouteWrapper allowedRole={["staff, RnD", "System Manager"]}>
                            <LegacyExcelUpload />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "salary-module",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <SalaryModule />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    // Full-page salary register – no sidebar/navbar wrapper
                    path: "salary-module/register",
                    element: (
                        <AuthRouteWrapper allowedRole="staff, RnD">
                            <SalaryRegisterFull />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "messages",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <MessagesPage />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "form-application",
                    element: (
                        <AuthRouteWrapper allowedRole="All_ProRnd_User">
                            <FormApplication />
                        </AuthRouteWrapper>
                    ),
                },
                {
                    path: "my-legacy-projects",
                    element: (
                        <AuthRouteWrapper allowedRole="Permanent Employee">
                            <MyLegacyProjects />
                        </AuthRouteWrapper>
                    ),
                },
            ],
        },
        {
            // Catch-all for unmatched paths — rendered outside the App shell
            // so it doesn't depend on auth/layout state.
            path: "*",
            element: <NotFound />,
        },
    ],
    {
        basename: import.meta.env.VITE_BASE_PATH || '',
    }
);

function ProfileLoadError({ onRetry }: { onRetry: () => void }) {
    return (
        <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', fontFamily: 'sans-serif', padding: 16 }}>
            <div style={{ maxWidth: 360, textAlign: 'center' }}>
                <p style={{ fontWeight: 700, marginBottom: 8 }}>Could not load your profile</p>
                <p style={{ fontSize: 13, color: '#52525B', marginBottom: 16 }}>
                    The server did not confirm which profile you are using, so the app has not been started. Check your connection and try again.
                </p>
                <button onClick={onRetry} style={{ height: 40, padding: '0 20px', borderRadius: 8, border: 0, background: '#D97757', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                    Retry
                </button>
            </div>
        </div>
    );
}

const rootEl = createRoot(document.getElementById('root') as HTMLElement);

// The acting profile must be known before anything else calls the backend (docs/role_delegation_implementation_plan.md F1).
function startApp() {
    bootstrapActingProfile().then(renderApp, () => rootEl.render(<ProfileLoadError onRetry={startApp} />));
}

function renderApp() {
  rootEl.render(
    <StrictMode>
      <ErrorBoundary>
        {/*
          enableSocket={false}: this outer provider mounts its own socket.io
          client independently of any nested <FrappeProvider> (App.tsx wraps
          its own subtree in one with enableSocket={false} already) — React
          context nesting doesn't stop a provider component from running its
          own effects. Without this, it opens a socket.io connection with no
          explicit socketPort, which resolves to the page's own origin with
          no port and fails outright (ERR_CONNECTION_REFUSED to
          http://<host>/socket.io/...), retrying forever. Nothing in this
          app currently relies on real-time socket updates.
        */}
        <FrappeProvider url={FRAPPE_BASE_URL} enableSocket={false}>
            <RouterProvider router={router} />
        </FrappeProvider>
      </ErrorBoundary>
    </StrictMode>
  );
}

startApp();

// Hidden, route-independent credit markers — decoded and inserted only at
// runtime, so the plaintext exists solely in the live page, never in a
// source file. Present on every route (including the 404 page) since these
// run once at module load, outside any route component.
if (typeof document !== 'undefined') {
    const credit = decodeCredit();

    const marker = document.createElement('meta');
    marker.setAttribute('name', 'developer');
    marker.setAttribute('content', credit);
    document.head.appendChild(marker);

    // Also visible via "Inspect Element" as an HTML comment, mirroring what
    // a static index.html comment would show — but only after JS runs, so
    // "View Page Source" (which shows the raw, un-decoded HTML) reveals
    // nothing.
    document.documentElement.prepend(document.createComment(` Developed by ${credit} `));

    const board = getGitLeaderboard();
    if (board.contributors.length > 0) {
        const leaderboardMarker = document.createElement('meta');
        leaderboardMarker.setAttribute('name', 'contributors');
        leaderboardMarker.setAttribute(
            'content',
            board.contributors.map((c) => `${c.name} (${c.percentage}%)`).join(', '),
        );
        document.head.appendChild(leaderboardMarker);
    }
}
