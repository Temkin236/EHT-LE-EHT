"use client";

import React, { useEffect } from "react";
import { Alert, Button, Card, Space, Typography } from "antd";
import { ReloadOutlined, SafetyOutlined } from "@ant-design/icons";
import Link from "next/link";

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Keep error details minimal in console; avoid exposing sensitive state on screen.
    console.error("UI boundary caught an error:", error?.message || "Unknown UI error");
  }, [error]);

  return (
    <Card style={{ borderRadius: 14 }}>
      <Space orientation="vertical" size={14} style={{ width: "100%" }}>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Something went wrong on this page
        </Typography.Title>
        <Alert
          type="error"
          showIcon
          title="Unable to display this view"
          description="This temporary display issue did not change your saved device data. You can retry or open public safety resources."
        />
        <Space wrap>
          <Button type="primary" icon={<ReloadOutlined />} onClick={() => reset()}>
            Try again
          </Button>
          <Link href="/resources">
            <Button icon={<SafetyOutlined />}>Support resources</Button>
          </Link>
          <Link href="/">
            <Button>Back home</Button>
          </Link>
        </Space>
      </Space>
    </Card>
  );
}
