-- CreateTable
CREATE TABLE "job_states" (
    "name" TEXT NOT NULL,
    "locked_until" TIMESTAMPTZ,
    "last_run_at" TIMESTAMPTZ,

    CONSTRAINT "job_states_pkey" PRIMARY KEY ("name")
);

