# Upgrading the agent

Stop the agent with the service manager, replace the binary, and start it again.

> **Note:** The agent keeps its state in the data directory.

> **Important:** Keep the old binary until the new one reports healthy.

> **Warning:** Do not delete the data directory during the upgrade.

> [!TIP]
> The upgrade takes about one minute per host.

Check the version with the status command when the agent is back.
