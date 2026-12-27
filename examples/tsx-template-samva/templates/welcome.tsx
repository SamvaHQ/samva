/** @jsxImportSource @samva/markup/email */
import { defineTemplate } from "@samva/markup";
import { Button, Email, Section } from "@samva/markup/email";
import { jsonSchema } from "@samva/markup/input-schema";

/** The three-field welcome email used by the TSX cookbook. */
export default defineTemplate({
  id: "welcome",
  schema: jsonSchema<{
    firstName: string;
    workspace: string;
    ctaUrl: string;
  }>({
    type: "object",
    properties: {
      firstName: { type: "string" },
      workspace: { type: "string" },
      ctaUrl: { type: "string" },
    },
    required: ["firstName", "workspace", "ctaUrl"],
    additionalProperties: false,
  }),
  fixtures: {
    default: {
      firstName: "Maya",
      workspace: "Acme",
      ctaUrl: "https://app.example.com",
    },
    team: {
      firstName: "Sam",
      workspace: "Design team",
      ctaUrl: "https://app.example.com/team",
    },
  },
  email: {
    subject: (input) => `Welcome to ${input.workspace}`,
    preheader: (input) => `Welcome aboard, ${input.firstName}`,
    body: (input) => (
      <Email lang="en" className="font-sans bg-background">
        <Section
          width={600}
          tableStyle={{ width: "100%", maxWidth: 600 }}
          className="rounded-card bg-card px-8 py-6"
        >
          <h1 className="font-heading text-foreground text-2xl font-bold">
            Welcome, {input.firstName}
          </h1>
          <p className="text-muted-foreground text-base">
            Thanks for joining <strong>Samva</strong>. Your workspace {input.workspace} is ready —
            open the{" "}
            <a href="https://samva.dev/docs" className="text-accent">
              docs
            </a>{" "}
            to begin.
          </p>
          <Button
            href={input.ctaUrl}
            width={200}
            height={48}
            backgroundColor="var(--color-primary)"
            color="var(--color-primary-foreground)"
            fontFamily="var(--font-sans)"
            borderRadius={6}
            style={{ borderRadius: "var(--radius)" }}
            className="bg-primary text-primary-foreground font-semibold"
          >
            Open dashboard
          </Button>
        </Section>
      </Email>
    ),
  },
});
