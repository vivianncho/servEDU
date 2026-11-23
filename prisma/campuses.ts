// Schools on ServEDU and their approved email domains.
//
// Domain matching is exact. List every domain students actually receive mail at
// (e.g. both "school.edu" and "students.school.edu" if both are issued).
//
// These are FICTIONAL development campuses. Before launch, replace them with
// the real pilot campus(es) and confirm the domains with each school.
export type CampusConfig = { slug: string; name: string; shortName: string; city: string; timezone: string; domains: string[] };

export const CAMPUSES: CampusConfig[] = [
  { slug: "demo-university", name: "Demo University", shortName: "Demo U", city: "Washington, DC", timezone: "America/New_York", domains: ["demo.edu"] },
  { slug: "sample-state", name: "Sample State University", shortName: "Sample State", city: "Springfield, IL", timezone: "America/Chicago", domains: ["samplestate.edu", "students.samplestate.edu"] },
  { slug: "example-tech", name: "Example Institute of Technology", shortName: "Example Tech", city: "Pasadena, CA", timezone: "America/Los_Angeles", domains: ["exampletech.edu"] },
];
