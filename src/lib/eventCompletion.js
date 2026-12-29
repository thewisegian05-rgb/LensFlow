import { supabase } from "./supabaseClient";

// One shared way to complete events, so that Schedule, Workflow and Clients
// all agree. "Completed" means the event is at the last Workflow stage.

// Marks events as fully completed: the Workflow stage, the event status and
// the linked project all move to "completed".
export async function markEventsCompleted(eventIds) {
  if (!eventIds || eventIds.length === 0) return { error: null };

  const { data: rows, error: selectError } = await supabase
    .from("schedule_events")
    .select("id, project_id")
    .in("id", eventIds);

  if (selectError) return { error: selectError };

  const { error: eventError } = await supabase
    .from("schedule_events")
    .update({ workflow_stage: "completed", status: "completed" })
    .in("id", eventIds);

  if (eventError) return { error: eventError };

  const projectIds = [
    ...new Set((rows || []).map((row) => row.project_id).filter(Boolean)),
  ];

  if (projectIds.length > 0) {
    const { error: projectError } = await supabase
      .from("projects")
      .update({ stage: "completed" })
      .in("id", projectIds);

    if (projectError) {
      console.error("Failed to sync linked projects:", projectError);
    }
  }

  return { error: null };
}

// Keeps the client's status in step with their events: "Completed" once every
// (non-cancelled) event of that client is completed, otherwise "Ongoing".
export async function syncClientStatus(clientId) {
  if (!clientId) return;

  const { data: clientEvents, error: eventsError } = await supabase
    .from("schedule_events")
    .select("workflow_stage")
    .eq("client_id", clientId)
    .or("status.is.null,status.neq.cancelled");

  if (eventsError) {
    console.error("Could not check the client's events:", eventsError);
    return;
  }

  const allCompleted =
    (clientEvents || []).length > 0 &&
    clientEvents.every((e) => e.workflow_stage === "completed");

  const { error: clientError } = await supabase
    .from("clients")
    .update({ project_status: allCompleted ? "Completed" : "Ongoing" })
    .eq("id", clientId);

  if (clientError) {
    console.error("Could not update the client status:", clientError);
  }
}