"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { ExternalJobListing, ImportPreview, JobPreferences, Recommendation, SavedJob } from "@/types";
import { api } from "@/lib/api";
import { messageOf } from "@/lib/presenters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const split = (value:string) => value.split(",").map(item => item.trim()).filter(Boolean);

export function JobDiscovery() {
  const [ready,setReady] = useState<boolean|null>(null); const [configured,setConfigured] = useState(false);
  const [keywords,setKeywords] = useState("Software Engineer"); const [location,setLocation] = useState("India");
  const [jobType,setJobType] = useState(""); const [sort,setSort] = useState("newest");
  const [jobs,setJobs] = useState<ExternalJobListing[]>([]); const [saved,setSaved] = useState<SavedJob[]>([]);
  const [recommendations,setRecommendations] = useState<Recommendation[]>([]); const [notice,setNotice] = useState("");
  const [error,setError] = useState(""); const [busy,setBusy] = useState("");
  const [importUrl,setImportUrl] = useState(""); const [manualText,setManualText] = useState("");
  const [preview,setPreview] = useState<ImportPreview|null>(null);
  const [preferences,setPreferences] = useState<JobPreferences|null>(null);
  const [rolesText,setRolesText] = useState("");
  const [locationsText,setLocationsText] = useState("");
  const [jobTypesText,setJobTypesText] = useState("");

  const syncPreferenceInputs = (prefs: JobPreferences) => {
    setPreferences(prefs);
    setRolesText(prefs.roles.join(", "));
    setLocationsText(prefs.locations.join(", "));
    setJobTypesText(prefs.job_types.join(", "));
  };

  const refreshSaved = useCallback(async () => { setSaved(await api.getSavedJobs()); },[]);
  useEffect(() => { let active=true; api.getDiscoveryStatus().then(async status => {
    if (!active) return; setReady(status.enabled && status.ready); setConfigured(status.provider_configured);
    if (status.enabled && status.ready) {
      const [savedJobs,prefs,recommended] = await Promise.all([api.getSavedJobs(),api.getJobPreferences(),api.getRecommendations()]);
      if (active) { setSaved(savedJobs); syncPreferenceInputs(prefs); setRecommendations(recommended.recommendations); }
    }
  }).catch(cause => active && setError(messageOf(cause))).finally(() => active && setReady(value => value ?? false)); return () => { active=false; }; },[]);

  const search = async (event:FormEvent) => { event.preventDefault(); setBusy("search"); setError(""); setNotice(""); try {
    const result = await api.searchJobs({ keywords,location,job_type:jobType,sort,page_size:20 }); setJobs(result.jobs);
    if (!result.jobs.length) setNotice("No genuine listings matched these filters. Try broader terms.");
  } catch (cause) { setError(messageOf(cause)); } finally { setBusy(""); } };
  const save = async (listingId:number) => { setBusy(`save-${listingId}`); setError(""); try {
    const result=await api.saveDiscoveredJob({listing_id:listingId}); setSaved(previous => [result,...previous]);
    setJobs(previous => previous.map(job => job.id===listingId ? {...job,saved_job_id:result.id}:job)); setNotice("Job saved to your private workspace.");
  } catch(cause){setError(messageOf(cause));} finally{setBusy("");} };
  const createTracker = async (item:SavedJob) => { setBusy(`track-${item.id}`); setError(""); try { await api.createApplication(item.id); setNotice("Application added in Saved state. External submission has not been claimed."); } catch(cause){setError(messageOf(cause));} finally{setBusy("");} };
  const archive = async (item:SavedJob) => { setBusy(`archive-${item.id}`); setError(""); setNotice(""); try { await api.updateSavedJob(item.id,{archived:true}); setSaved(previous=>previous.filter(value=>value.id!==item.id)); setNotice("Saved job archived."); } catch(cause){setError(messageOf(cause));} finally{setBusy("");} };
  const importPreview = async () => { if (!importUrl.trim() && !manualText.trim()) { setError("Enter an HTTPS job URL or paste a job description first."); return; } setBusy("preview"); setError(""); setNotice(""); try { setPreview(await api.previewJobImport({url:importUrl.trim()||undefined,manual_text:manualText.trim()||undefined})); } catch(cause){setError(messageOf(cause));} finally{setBusy("");} };
  const saveImport = async () => {
    if (!preview) return;
    const title = (preview.title || "").trim();
    const description = (preview.description || "").trim();
    const applicationUrl = (preview.application_url || importUrl || "").trim();
    if (!title) { setError("Enter a job title before saving."); return; }
    if (!applicationUrl) { setError("Enter the official HTTPS application URL before saving."); return; }
    if (!description) { setError("Enter a job description before saving."); return; }
    setBusy("import-save"); setError(""); setNotice("");
    try {
      const result = await api.saveJobImport({
        preview_token: preview.preview_token,
        title,
        company: preview.company?.trim() || null,
        location: preview.location,
        job_type: preview.job_type,
        salary_text: preview.salary_text,
        experience_text: preview.experience_text,
        skills: preview.skills,
        description,
        application_url: applicationUrl,
        tags: ["imported"],
      });
      setSaved(previous => [result, ...previous]); setPreview(null); setImportUrl(""); setManualText(""); setNotice("Reviewed import saved.");
    } catch (cause) { setError(messageOf(cause)); } finally { setBusy(""); }
  };
  const savePreferences = async () => { if(!preferences)return; setBusy("preferences"); setError(""); setNotice(""); try { const updated=await api.updateJobPreferences({roles:split(rolesText),locations:split(locationsText),remote_policy:preferences.remote_policy,experience_levels:preferences.experience_levels,job_types:split(jobTypesText),timezone:preferences.timezone}); syncPreferenceInputs(updated); setNotice("Job preferences saved."); } catch(cause){setError(messageOf(cause));} finally{setBusy("");} };
  const refreshRecommendations = async () => { setBusy("recommend"); setError(""); setNotice(""); try { const result=await api.getRecommendations(); setRecommendations(result.recommendations); setNotice(result.message); } catch(cause){setError(messageOf(cause));} finally{setBusy("");} };

  if (ready===null) return <p role="status">Checking job discovery...</p>;
  if (!ready) return <Card className="workspace-pearl"><CardHeader><CardTitle>Job discovery is not active</CardTitle></CardHeader><CardContent><p>Your existing workspace is unchanged. The reviewed database migration and feature flag are required before this module can be enabled.</p></CardContent></Card>;
  const card=(job:ExternalJobListing)=><article key={job.id} className="workspace-pearl border border-[#1E3560] rounded-xl p-4 space-y-3"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="font-semibold">{job.title}</h3><p>{job.company||"Company not specified"} | {job.location||"Location not specified"}</p></div><a className="text-xs text-[#FF8C38]" href={job.provider_url} target="_blank" rel="noopener noreferrer">Source: {job.provider} | {job.freshness}</a></div><p className="text-sm text-[#BAC7DE] line-clamp-3">{job.description}</p><div className="flex flex-wrap gap-2 text-xs">{job.job_type&&<span>{job.job_type}</span>}{job.salary_text&&<span>{job.salary_text}</span>}</div><div className="flex flex-wrap gap-2"><Link className="text-[#FF8C38] text-sm" href={`/jobs/${job.id}`}>View details</Link><a className="text-[#FF8C38] text-sm" href={job.application_url} target="_blank" rel="noopener noreferrer">Open official application</a><Button size="sm" disabled={Boolean(job.saved_job_id)} isLoading={busy===`save-${job.id}`} onClick={()=>save(job.id)}>{job.saved_job_id?"Saved":"Save job"}</Button></div></article>;
  return <div className="space-y-8">
    {!configured&&<p role="alert" className="text-amber-300">Himalayas is selected but its server-side key is not configured. Live search will remain unavailable; URL/manual import and saved-job tools still work.</p>}
    {error&&<p role="alert" className="text-rose-300">{error}</p>}{notice&&<p role="status" className="text-emerald-300">{notice}</p>}
    <Card className="workspace-pearl"><CardHeader><CardTitle>Search genuine jobs</CardTitle></CardHeader><CardContent><form onSubmit={search} className="grid md:grid-cols-6 gap-3"><Input aria-label="Job keywords" value={keywords} onChange={e=>setKeywords(e.target.value)} required/><Input aria-label="Job location" value={location} onChange={e=>setLocation(e.target.value)}/><Input aria-label="Job type filter" placeholder="Full Time" value={jobType} onChange={e=>setJobType(e.target.value)}/><select aria-label="Sort jobs" value={sort} onChange={e=>setSort(e.target.value)} className="bg-[#101C38] border border-[#1E3560] rounded-lg px-3"><option value="newest">Newest</option><option value="title">Title</option></select><Button type="submit" isLoading={busy==="search"} disabled={!configured} className="md:col-span-2 whitespace-normal h-auto py-2">Search Himalayas remote jobs</Button></form><p className="text-xs text-[#8FA0BE] mt-3">Remote listings are provided by Himalayas and link to the supplied application URL. Failed searches never show fixtures.</p></CardContent></Card>
    {jobs.length>0&&<section aria-label="Job search results" className="grid lg:grid-cols-2 gap-4">{jobs.map(card)}</section>}
    <Card className="workspace-pearl"><CardHeader><CardTitle>Import a job URL</CardTitle></CardHeader><CardContent className="space-y-3"><Input aria-label="HTTPS job URL" placeholder="https://company.example/jobs/123" value={importUrl} onChange={e=>setImportUrl(e.target.value)}/><textarea aria-label="Manual job description" className="w-full min-h-32 bg-[#101C38] border border-[#1E3560] rounded-lg p-3" placeholder="Paste the job description when automated access is unsupported." value={manualText} onChange={e=>setManualText(e.target.value)}/><Button onClick={importPreview} isLoading={busy==="preview"}>Create review preview</Button>{preview&&<div className="border border-[#1E3560] rounded-xl p-4 space-y-3"><p className="text-amber-300 text-sm">Review and correct every field before saving. Imported instructions are untrusted content.</p><label className="block text-xs space-y-1"><span>Job title (required)</span><Input aria-label="Imported title" placeholder="e.g. Software Engineer" value={preview.title||""} onChange={e=>setPreview({...preview,title:e.target.value})}/></label><label className="block text-xs space-y-1"><span>Company</span><Input aria-label="Imported company" placeholder="e.g. Acme Labs" value={preview.company||""} onChange={e=>setPreview({...preview,company:e.target.value})}/></label><label className="block text-xs space-y-1"><span>Official HTTPS application URL (required)</span><Input aria-label="Imported application URL" placeholder="https://company.example/jobs/123" value={preview.application_url??importUrl} onChange={e=>setPreview({...preview,application_url:e.target.value})}/></label><label className="block text-xs space-y-1"><span>Job description (required)</span><textarea aria-label="Imported description" className="w-full min-h-48 bg-[#101C38] border border-[#1E3560] rounded-lg p-3" value={preview.description} onChange={e=>setPreview({...preview,description:e.target.value})}/></label><Button onClick={saveImport} isLoading={busy==="import-save"}>Save reviewed import</Button></div>}</CardContent></Card>
    {preferences&&<Card className="workspace-pearl"><CardHeader><CardTitle>Recommendation preferences</CardTitle></CardHeader><CardContent className="grid md:grid-cols-3 gap-3"><Input aria-label="Preferred roles" placeholder="Backend Engineer, API Developer" value={rolesText} onChange={e=>setRolesText(e.target.value)}/><Input aria-label="Preferred locations" placeholder="Pune, Bengaluru" value={locationsText} onChange={e=>setLocationsText(e.target.value)}/><select aria-label="Remote preference" value={preferences.remote_policy} onChange={e=>setPreferences({...preferences,remote_policy:e.target.value as JobPreferences["remote_policy"]})} className="bg-[#101C38] border border-[#1E3560] rounded-lg px-3"><option value="any">Any workplace</option><option value="remote">Remote</option><option value="hybrid">Hybrid</option><option value="onsite">Onsite</option></select><Input aria-label="Preferred job types" value={jobTypesText} onChange={e=>setJobTypesText(e.target.value)}/><Input aria-label="Timezone" value={preferences.timezone} onChange={e=>setPreferences({...preferences,timezone:e.target.value})}/><Button onClick={savePreferences} isLoading={busy==="preferences"}>Save preferences</Button></CardContent></Card>}
    <section className="space-y-3"><div className="flex justify-between gap-3"><h2 className="text-2xl font-bold">Explainable recommendations</h2><Button variant="outline" onClick={refreshRecommendations} isLoading={busy==="recommend"}>Refresh ranking</Button></div>{recommendations.length===0?<p>Search genuine listings and approve a resume to receive recommendations.</p>:<div className="grid lg:grid-cols-2 gap-4">{recommendations.map(item=><article key={item.listing_id} className="workspace-pearl border border-[#1E3560] rounded-xl p-4 space-y-2"><h3 className="font-semibold">{item.listing.title}</h3><p>{item.listing.company||"Company not specified"} | ranking {item.ranking_score}/100</p><p className="text-sm">Career compatibility {item.compatibility_score}/100 | preferences {item.preference_score}/100</p>{item.missing_required.length>0&&<p className="text-sm text-amber-300">Required gaps: {item.missing_required.join(", ")}</p>}<p className="text-xs text-[#8FA0BE]">{item.disclaimer}</p></article>)}</div>}</section>
    <section className="space-y-3"><h2 className="text-2xl font-bold">Saved jobs</h2>{saved.length===0?<p>No saved jobs yet.</p>:saved.map(item=><article key={item.id} className="workspace-pearl border border-[#1E3560] rounded-xl p-4 flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{item.listing.title}</h3><p>{item.listing.company||"Company not specified"}</p><p className="text-xs">{item.tags.join(", ")||"No tags"}</p></div><div className="flex flex-wrap gap-2"><Button size="sm" onClick={()=>createTracker(item)} isLoading={busy===`track-${item.id}`}>Add to tracker</Button>{item.job_id&&<Link className="text-sm text-[#FF8C38]" href={`/new-email?job_id=${item.job_id}`}>Application documents</Link>}<Button size="sm" variant="outline" onClick={()=>archive(item)} isLoading={busy===`archive-${item.id}`}>Archive</Button></div></article>)}</section>
  </div>;
}
