import React from "react";

export default function CloudWorkflowUnavailable({ message }) {
  return <div role="status"><p>{message}</p><p>Continue preparing your feasibility estimate. A cloud approval must be recorded through the enabled review service before it can be shared as approved.</p></div>;
}
