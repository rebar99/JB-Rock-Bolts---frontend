import { useNavigate } from "react-router-dom";
import { ArrowLeft, Building2, HardHat, LogOut, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";

export default function HRDepartmentSelect() {
    const { user, selectHRDepartment, logout } = useAuth();
    const navigate = useNavigate();

    const handleSelect = (dept) => {
        selectHRDepartment(dept);
        navigate("/hr", { replace: true });
    };

    return (
        <main className="relative min-h-screen overflow-hidden bg-slate-50 px-5 py-6 sm:px-8 lg:px-12">
            <div className="absolute inset-x-0 top-0 h-[430px] bg-gradient-to-br from-slate-950 via-[#132c58] to-indigo-900" />
            <div className="absolute -top-32 right-[8%] h-80 w-80 rounded-full bg-cyan-400/20 blur-3xl" />
            <div className="absolute top-44 -left-24 h-64 w-64 rounded-full bg-indigo-400/20 blur-3xl" />

            <section className="relative mx-auto w-full max-w-5xl">
                <header className="flex items-center justify-between gap-4 border-b border-white/15 py-3 text-white sm:py-5">
                    <div className="flex items-center gap-3 sm:gap-4">
                        <div className="flex h-12 w-[84px] shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1.5 shadow-md ring-1 ring-white/25 sm:h-14 sm:w-[98px]">
                            <img src={jbEngineeringLogo} alt="JB Engineering" className="h-full w-full object-contain" />
                        </div>
                        <div>
                            <p className="text-xl font-extrabold tracking-wide sm:text-2xl">HR DEPARTMENT</p>
                            <p className="mt-0.5 text-xs font-medium tracking-wide text-slate-300">DEPARTMENT WORKSPACE SELECTION</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                        <Button
                            variant="outline"
                            onClick={() => navigate("/")}
                            className="border-white/25 bg-white/10 text-white hover:bg-white hover:text-slate-900"
                        >
                            <ArrowLeft className="mr-2 h-4 w-4" />
                            Back to Apps
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => logout("HR")}
                            className="border-white/25 bg-white/10 text-white hover:bg-white hover:text-slate-900"
                        >
                            <LogOut className="mr-2 h-4 w-4" />
                            Logout
                        </Button>
                    </div>
                </header>

                <div className="pt-8 pb-6 text-center text-white sm:pt-10 sm:pb-8">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs text-slate-100 backdrop-blur">
                        <Users className="h-3.5 w-3.5 text-cyan-300" />
                        Signed in as {user?.name}
                    </div>
                    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Select HR Department</h1>
                    <p className="mx-auto mt-2 max-w-2xl px-4 text-sm leading-6 text-slate-200 sm:text-base">
                        Choose a department workspace to open its dedicated employees, attendance, payroll, leave records, and reports.
                    </p>
                </div>

                <div className="mx-auto flex max-w-3xl flex-wrap justify-center gap-4">
                    <button
                        type="button"
                        onClick={() => handleSelect("head_office")}
                        className="group relative flex w-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-blue-400 hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-blue-500 sm:w-[320px]"
                    >
                        <div>
                            <div className="mb-3.5 flex items-center justify-between">
                                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700 ring-1 ring-blue-100 transition-colors group-hover:bg-blue-600 group-hover:text-white">
                                    <Building2 className="h-5 w-5" />
                                </div>
                                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                                    Corporate HR
                                </span>
                            </div>
                            <h2 className="text-lg font-bold text-slate-900 group-hover:text-blue-700">
                                Head Office Department
                            </h2>
                            <p className="mt-1.5 text-xs leading-5 text-slate-600">
                                Manage Head Office employees, daily attendance, attendance reports, salary processing, leave management, and system backups.
                            </p>
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-blue-700">
                            <span>Open Head Office HR</span>
                            <span className="transition-transform group-hover:translate-x-1">&rarr;</span>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => handleSelect("site")}
                        className="group relative flex w-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-emerald-400 hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 sm:w-[320px]"
                    >
                        <div>
                            <div className="mb-3.5 flex items-center justify-between">
                                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100 transition-colors group-hover:bg-emerald-600 group-hover:text-white">
                                    <HardHat className="h-5 w-5" />
                                </div>
                                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                                    Site Operations HR
                                </span>
                            </div>
                            <h2 className="text-lg font-bold text-slate-900 group-hover:text-emerald-700">
                                Site Department
                            </h2>
                            <p className="mt-1.5 text-xs leading-5 text-slate-600">
                                Independent HR workspace for Site staff — separate employee records, attendance, attendance reports, payroll, leave, and backups.
                            </p>
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-semibold text-emerald-700">
                            <span>Open Site HR</span>
                            <span className="transition-transform group-hover:translate-x-1">&rarr;</span>
                        </div>
                    </button>
                </div>
            </section>
        </main>
    );
}
