"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function GatewaySensorsPage() {
  return (
    <div className="container mx-auto p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Gateway Sensors</h1>
        <p className="text-muted-foreground mt-2">
          View and manage sensors connected to the gateway
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Sensor List</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            Gateway sensor management interface coming soon...
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
