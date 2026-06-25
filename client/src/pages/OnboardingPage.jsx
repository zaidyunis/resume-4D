import { useNavigate } from "react-router-dom";

import ContentManager from "../components/ContentManager.jsx";

function OnboardingPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-8">
      <div className="flex flex-col gap-3">
        <p className="label-mono">Step 01 / Setup</p>
        <h1 className="text-2xl font-semibold tracking-tight">
          Build your content pool
        </h1>
        <p className="text-sm leading-6 text-neutral-600">
          Upload everything you might put on a resume — past resumes, project
          notes, bullet points. Resume 4D reads the text and draws on it to
          tailor each new resume. Only the extracted text is stored, never the
          original files. You can change this anytime in Settings.
        </p>
      </div>

      <ContentManager
        showList
        allowClear
        onUploaded={() => navigate("/create", { replace: true })}
      />
    </div>
  );
}

export default OnboardingPage;
