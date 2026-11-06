export const dynamic = "force-dynamic";

import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CreateCompanyForm } from "@/components/companies/create-company-form";
import { CompanyRowActions } from "@/components/companies/company-row-actions";
import { requirePlatformOwner } from "@/lib/auth/session";
import { companyUrl } from "@/lib/company-host";
import { formatDate } from "@/lib/format";
import { listCompanies } from "@/lib/services/platform/companies";

export const metadata = { title: "Companies" };

export default async function CompaniesPage() {
  await requirePlatformOwner();
  const companies = await listCompanies();

  return (
    <div className="space-y-6">
      <PageHeader title="Companies" description="The businesses using this platform. You can see each one's details here, but not its data." />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">All companies</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Web address</TableHead>
                <TableHead>First admin</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((company) => {
                const url = companyUrl(company.slug);
                return (
                  <TableRow key={company.id}>
                    <TableCell className="font-medium">
                      {company.name}
                      {company.isPlatformOwner && <span className="ml-2 text-xs font-normal text-muted-foreground">Your company</span>}
                    </TableCell>
                    <TableCell>
                      <a href={url} target="_blank" rel="noreferrer" className="text-primary hover:underline">{url}</a>
                    </TableCell>
                    <TableCell>
                      {company.firstAdmin ? (
                        <>
                          {company.firstAdmin.email}
                          {!company.firstAdmin.accepted && <span className="ml-2 text-xs text-muted-foreground">Invite pending</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell>{company.status === "ACTIVE" ? "Active" : "Suspended"}</TableCell>
                    <TableCell>{formatDate(company.createdAt)}</TableCell>
                    <TableCell className="text-right">
                      {!company.isPlatformOwner && (
                        <CompanyRowActions
                          companyId={company.id}
                          companyName={company.name}
                          suspended={company.status !== "ACTIVE"}
                          invitePending={Boolean(company.firstAdmin && !company.firstAdmin.accepted)}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <CreateCompanyForm addressSuffix={companyUrl("").replace(/^https?:\/\/\.?/, ".")} />
    </div>
  );
}
