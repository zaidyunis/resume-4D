import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useAuth } from "../auth/AuthContext.jsx";
import {
  addContentFiles,
  addJob,
  clearContentFiles,
  deleteContentFile,
  deleteJob,
  listContentFiles,
  listJobs,
} from "../lib/db.js";

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const { session } = useAuth();

  const [contentFiles, setContentFiles] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      const [files, history] = await Promise.all([listContentFiles(), listJobs()]);
      setContentFiles(files);
      setJobs(history);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!session) {
      setContentFiles([]);
      setJobs([]);
      setLoaded(false);
      return;
    }
    refresh();
  }, [session, refresh]);

  const addContent = useCallback(async (files) => {
    const saved = await addContentFiles(files);
    setContentFiles((current) => [...current, ...saved]);
    return saved;
  }, []);

  const removeContent = useCallback(async (id) => {
    await deleteContentFile(id);
    setContentFiles((current) => current.filter((file) => file.id !== id));
  }, []);

  const clearContent = useCallback(async () => {
    await clearContentFiles();
    setContentFiles([]);
  }, []);

  const addResume = useCallback(async (job) => {
    const saved = await addJob(job);
    if (saved) setJobs((current) => [saved, ...current]);
    return saved;
  }, []);

  const removeResume = useCallback(async (id) => {
    await deleteJob(id);
    setJobs((current) => current.filter((job) => job.id !== id));
  }, []);

  const value = useMemo(
    () => ({
      contentFiles,
      jobs,
      loaded,
      error,
      hasContent: contentFiles.length > 0,
      refresh,
      addContent,
      removeContent,
      clearContent,
      addResume,
      removeResume,
    }),
    [
      contentFiles,
      jobs,
      loaded,
      error,
      refresh,
      addContent,
      removeContent,
      clearContent,
      addResume,
      removeResume,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error("useData must be used within a DataProvider");
  }
  return context;
}
